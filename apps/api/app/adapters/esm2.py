"""Real reproducible ESM-2 inference adapter (Hugging Face transformers).

Strictly gated by HELIX_ENABLE_LOCAL_ESM=true AND availability of torch/transformers.
Never fabricates embeddings, logits, or mutation scores when disabled or unmounted.
"""

from __future__ import annotations

import importlib.util
import logging
import math
import time
from typing import Any

from helix.sequence import STANDARD_AA
from app.core.config import settings

logger = logging.getLogger(__name__)

STANDARD_ALPHABET = sorted(STANDARD_AA)
DEFAULT_SEED = 42

MODEL_ID_MAP = {
    "esm2-t6-8m": "facebook/esm2_t6_8M_UR50D",
    "esm2_t6_8M_UR50D": "facebook/esm2_t6_8M_UR50D",
    "esm2_t33_650M_UR50D": "facebook/esm2_t33_650M_UR50D",
    "facebook/esm2_t6_8M_UR50D": "facebook/esm2_t6_8M_UR50D",
    "facebook/esm2_t33_650M_UR50D": "facebook/esm2_t33_650M_UR50D",
}


def resolve_hf_repo_id(model_id: str | None) -> str:
    if not model_id:
        return settings.helix_esm_model_id
    return MODEL_ID_MAP.get(model_id, model_id)


def classify_delta_logp(delta_logp: float) -> str:
    if delta_logp <= -1.5:
        return "deleterious"
    if delta_logp >= 0.5:
        return "beneficial"
    return "neutral"


def _compute_pca_2d(vectors: list[list[float]], labels: list[str]) -> list[dict[str, Any]]:
    """Deterministic 2D projection via centered SVD (pure numpy-free fallback using torch if present)."""
    if len(vectors) < 2:
        return [{"label": lbl, "x": 0.0, "y": 0.0, "group": "residue"} for lbl in labels]
    try:
        import numpy as np
        mat = np.asarray(vectors, dtype=np.float64)
        centered = mat - mat.mean(axis=0, keepdims=True)
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        coords = centered @ vt[:2].T
        if coords.shape[1] < 2:
            coords = np.pad(coords, ((0, 0), (0, 2 - coords.shape[1])))
        return [
            {
                "label": labels[i],
                "x": round(float(coords[i, 0]), 5),
                "y": round(float(coords[i, 1]), 5),
                "group": "residue",
            }
            for i in range(len(labels))
        ]
    except Exception:
        # Do not mislabel raw coordinates as PCA when numpy is unavailable.
        return []


def _build_provenance(
    hf_repo_id: str,
    device: str,
    execution_ms: float,
    model_revision: str = "unpinned",
    seed: int = DEFAULT_SEED,
) -> dict[str, Any]:
    torch_ver = None
    tf_ver = None
    if importlib.util.find_spec("torch") is not None:
        try:
            import torch
            torch_ver = getattr(torch, "__version__", None)
        except Exception:
            pass
    if importlib.util.find_spec("transformers") is not None:
        try:
            import transformers
            tf_ver = getattr(transformers, "__version__", None)
        except Exception:
            pass
    return {
        "model_id": hf_repo_id,
        "model_revision": model_revision,
        "transformers_version": tf_ver or "not_installed",
        "torch_version": torch_ver or "not_installed",
        "device": device,
        "seed": seed,
        "execution_ms": round(float(execution_ms), 2),
    }


class ESM2Adapter:
    def __init__(
        self,
        model_id: str | None = None,
        enabled: bool | None = None,
        seed: int = DEFAULT_SEED,
    ):
        self.model_id = resolve_hf_repo_id(model_id)
        self.enabled = settings.helix_enable_local_esm if enabled is None else enabled
        self.seed = seed
        self._model = None
        self._tokenizer = None
        self._device = "cpu"
        self._revision = settings.helix_esm_model_revision or "unpinned"

    @property
    def dependencies_available(self) -> bool:
        return (
            importlib.util.find_spec("torch") is not None
            and importlib.util.find_spec("transformers") is not None
        )

    @property
    def weights_loaded(self) -> bool:
        return self._model is not None and self._tokenizer is not None

    @property
    def is_configured(self) -> bool:
        return bool(self.enabled and self.dependencies_available)

    def _seed_everything(self) -> None:
        import torch
        torch.manual_seed(self.seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(self.seed)

    def _ensure_loaded(self) -> None:
        if self._model is not None and self._tokenizer is not None:
            return
        import torch
        from transformers import AutoModelForMaskedLM, AutoTokenizer

        self._seed_everything()
        self._device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Loading real ESM-2 MaskedLM weights: %s on %s", self.model_id, self._device)
        rev_kw = {"revision": settings.helix_esm_model_revision} if settings.helix_esm_model_revision else {}
        try:
            self._tokenizer = AutoTokenizer.from_pretrained(self.model_id, **rev_kw)
            self._model = AutoModelForMaskedLM.from_pretrained(self.model_id, **rev_kw).to(self._device)
        except Exception as exc:
            if settings.helix_esm_model_revision:
                raise RuntimeError(
                    f"Pinned Hugging Face revision '{settings.helix_esm_model_revision}' "
                    f"for '{self.model_id}' could not be resolved: {exc}"
                ) from exc
            raise
        self._model.eval()
        self._revision = str(getattr(self._model.config, "_commit_hash", None) or settings.helix_esm_model_revision or "unpinned")

    def _disabled_response(self, t0: float, extra: dict[str, Any] | None = None) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "adapter_configured": False,
            "provenance": _build_provenance(
                hf_repo_id=self.model_id,
                device="none",
                execution_ms=(time.perf_counter() - t0) * 1000.0,
                seed=self.seed,
            ),
            "message": (
                "Local ESM-2 adapter is disabled. Set HELIX_ENABLE_LOCAL_ESM=true "
                "with torch and transformers installed for real neural inference."
            ),
        }
        if extra:
            payload.update(extra)
        return payload

    def embed(
        self,
        sequence: str,
        pooling: str = "mean",
        layers: list[int] | None = None,
        include_projection: bool = True,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        if not self.is_configured:
            return self._disabled_response(t0, {"embedding": None, "shape": None, "projection": None})

        if len(sequence) > 1022:
            raise ValueError(f"ESM-2 supports sequences up to 1022 residues; got {len(sequence)}.")
        import torch
        self._ensure_loaded()
        self._seed_everything()
        inputs = self._tokenizer(sequence, return_tensors="pt", add_special_tokens=True)
        inputs = {k: v.to(self._device) for k, v in inputs.items()}

        with torch.no_grad():
            outputs = self._model(**inputs, output_hidden_states=True)
            layer_idx = (layers or [-1])[-1]
            hidden = outputs.hidden_states[layer_idx][0].detach().cpu()

        residue_states = hidden[1:-1]  # strip BOS/EOS tokens
        if pooling == "cls":
            vec = hidden[0]
            embedding_list = vec.tolist()
            shape = list(vec.shape)
        elif pooling == "per_residue":
            embedding_list = residue_states.tolist()
            shape = list(residue_states.shape)
        else:
            vec = residue_states.mean(dim=0)
            embedding_list = vec.tolist()
            shape = list(vec.shape)

        projection = None
        if include_projection:
            labels = [f"{aa}{i + 1}" for i, aa in enumerate(sequence)]
            projection = _compute_pca_2d(residue_states.tolist(), labels)

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "adapter_configured": True,
            "model_id": self.model_id,
            "pooling": pooling,
            "shape": shape,
            "embedding": embedding_list,
            "projection": projection,
            "provenance": _build_provenance(self.model_id, self._device, elapsed_ms, self._revision, self.seed),
            "message": "Computed real ESM-2 embeddings.",
        }

    def token_probabilities(
        self,
        sequence: str,
        temperature: float = 1.0,
    ) -> dict[str, Any]:
        """Compute real 20 x L amino-acid probability matrix over standard 20 amino acids."""
        t0 = time.perf_counter()
        if not self.is_configured:
            return self._disabled_response(
                t0,
                {"alphabet": STANDARD_ALPHABET, "positions": None, "matrix": None},
            )

        if float(temperature) <= 0.0:
            raise ValueError(f"temperature must be > 0; got {temperature}.")
        if len(sequence) > 1022:
            raise ValueError(f"ESM-2 supports sequences up to 1022 residues; got {len(sequence)}.")
        import torch
        self._ensure_loaded()
        self._seed_everything()

        aa_token_ids = [self._tokenizer.convert_tokens_to_ids(aa) for aa in STANDARD_ALPHABET]
        inputs = self._tokenizer(sequence, return_tensors="pt", add_special_tokens=True)
        inputs = {k: v.to(self._device) for k, v in inputs.items()}

        with torch.no_grad():
            logits = self._model(**inputs).logits[0, 1 : 1 + len(sequence), :]  # [L, V]
            aa_logits = logits[:, aa_token_ids] / float(temperature)  # [L, 20]
            probs = torch.softmax(aa_logits, dim=-1).detach().cpu()  # [L, 20]

        # Return shape [20][L] so each row corresponds to an amino acid in STANDARD_ALPHABET
        matrix_20_x_l = [
            [round(float(probs[pos_idx, aa_idx]), 6) for pos_idx in range(len(sequence))]
            for aa_idx in range(len(STANDARD_ALPHABET))
        ]
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "adapter_configured": True,
            "model_id": self.model_id,
            "alphabet": STANDARD_ALPHABET,
            "positions": list(range(1, len(sequence) + 1)),
            "matrix": matrix_20_x_l,
            "provenance": _build_provenance(self.model_id, self._device, elapsed_ms, self._revision, self.seed),
            "message": "Computed real ESM-2 20 x L token probability matrix.",
        }

    def score_mutations(
        self,
        sequence: str,
        mutations: list[dict[str, Any]],
    ) -> dict[str, Any]:
        """Compute zero-shot masked-marginal delta log P = log P(mut) - log P(wt) for each mutation."""
        t0 = time.perf_counter()
        if not self.is_configured:
            return self._disabled_response(t0, {"mutation_scores": None})

        import torch
        self._ensure_loaded()
        self._seed_everything()

        scores: list[dict[str, Any]] = []
        with torch.no_grad():
            # Masked-marginal scores depend on the masked position, not the
            # requested mutant. Reuse one forward pass for all substitutions
            # at a position and batch the unique positions together.
            by_position: dict[int, list[dict[str, Any]]] = {}
            for mut in mutations:
                by_position.setdefault(int(mut["position"]), []).append(mut)
            masked_sequences = [
                sequence[:pos - 1] + self._tokenizer.mask_token + sequence[pos:]
                for pos in by_position
            ]
            batch = self._tokenizer(masked_sequences, return_tensors="pt", padding=True, add_special_tokens=True)
            batch = {k: v.to(self._device) for k, v in batch.items()}
            logits_batch = self._model(**batch).logits
            for row, (pos, position_mutations) in enumerate(by_position.items()):
                log_probs = torch.log_softmax(logits_batch[row, pos, :], dim=-1)
                for mut in position_mutations:
                    wt = str(mut["wildtype"]).upper()
                    mt = str(mut["mutant"]).upper()
                    wt_lp = float(log_probs[self._tokenizer.convert_tokens_to_ids(wt)].item())
                    mt_lp = float(log_probs[self._tokenizer.convert_tokens_to_ids(mt)].item())
                    delta_lp = round(mt_lp - wt_lp, 4)
                    scores.append({"position": pos, "wildtype": wt, "mutant": mt,
                                   "label": f"{wt}{pos}{mt}", "wt_log_prob": round(wt_lp, 4),
                                   "mt_log_prob": round(mt_lp, 4), "delta_log_prob": delta_lp,
                                   "fitness_class": classify_delta_logp(delta_lp)})

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "adapter_configured": True,
            "model_id": self.model_id,
            "mutation_scores": scores,
            "provenance": _build_provenance(self.model_id, self._device, elapsed_ms, self._revision, self.seed),
            "message": f"Computed zero-shot delta log P scores for {len(scores)} mutation(s).",
        }


# Backward-compatible class alias & singleton
Esm2Adapter = ESM2Adapter
esm2_adapter = ESM2Adapter()
