"""Pluggable ESM Cambrian (ESMC 300M / 600M) adapter using the official `esm` package.

Strictly gated by HELIX_ENABLE_LOCAL_ESMC=true AND availability of `esm` + `torch`.
Never fabricates neural embeddings, logits, or mutation scores when disabled.
"""

from __future__ import annotations

import importlib.util
import logging
import time
from typing import Any

from helix.sequence import STANDARD_AA
from app.adapters.esm2 import DEFAULT_SEED, _compute_pca_2d, classify_delta_logp
from app.core.config import settings

logger = logging.getLogger(__name__)

STANDARD_ALPHABET = sorted(STANDARD_AA)

ESMC_MODEL_MAP = {
    "esmc-300m": "esmc_300m",
    "esmc_300m": "esmc_300m",
    "esmc-600m": "esmc_600m",
    "esmc_600m": "esmc_600m",
}


def resolve_esmc_name(model_id: str | None) -> str:
    if not model_id:
        return "esmc_300m"
    return ESMC_MODEL_MAP.get(model_id, "esmc_300m")


def _build_esmc_provenance(
    model_name: str,
    device: str,
    execution_ms: float,
    seed: int = DEFAULT_SEED,
) -> dict[str, Any]:
    torch_ver = "not_installed"
    esm_ver = "not_installed"
    if importlib.util.find_spec("torch") is not None:
        try:
            import torch
            torch_ver = getattr(torch, "__version__", "unknown")
        except Exception:
            pass
    if importlib.util.find_spec("esm") is not None:
        try:
            import esm
            esm_ver = getattr(esm, "__version__", "unknown")
        except Exception:
            pass
    return {
        "model_id": model_name,
        "model_revision": "evolutionaryscale/esm-cambrian",
        "transformers_version": f"esm:{esm_ver}",
        "torch_version": torch_ver,
        "device": device,
        "seed": seed,
        "execution_ms": round(float(execution_ms), 2),
    }


class ESMCAdapter:
    def __init__(
        self,
        model_id: str | None = "esmc_300m",
        enabled: bool | None = None,
        seed: int = DEFAULT_SEED,
    ):
        self.model_id = resolve_esmc_name(model_id)
        self.enabled = settings.helix_enable_local_esmc if enabled is None else enabled
        self.seed = seed
        self._model = None
        self._device = "cpu"

    @property
    def dependencies_available(self) -> bool:
        return (
            importlib.util.find_spec("torch") is not None
            and importlib.util.find_spec("esm") is not None
        )

    @property
    def weights_loaded(self) -> bool:
        return self._model is not None

    @property
    def is_configured(self) -> bool:
        return bool(self.enabled and self.dependencies_available)

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        import torch
        from esm.models.esmc import ESMC

        torch.manual_seed(self.seed)
        self._device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Loading real ESMC model: %s on %s", self.model_id, self._device)
        self._model = ESMC.from_pretrained(self.model_id).to(self._device)
        self._model.eval()

    def _disabled_response(self, t0: float, extra: dict[str, Any] | None = None) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "adapter_configured": False,
            "provenance": _build_esmc_provenance(
                model_name=self.model_id,
                device="none",
                execution_ms=(time.perf_counter() - t0) * 1000.0,
                seed=self.seed,
            ),
            "message": (
                "Local ESMC adapter is disabled. Set HELIX_ENABLE_LOCAL_ESMC=true "
                "with `esm` and `torch` installed for real ESM Cambrian inference."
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

        import torch
        from esm.sdk.api import ESMProtein, LogitsConfig

        self._ensure_loaded()
        protein = ESMProtein(sequence=sequence)
        with torch.no_grad():
            tensor = self._model.encode(protein)
            out = self._model.logits(tensor, LogitsConfig(sequence=True, return_embeddings=True))
            hidden = out.embeddings[0].detach().cpu()

        residue_states = hidden[1:-1]
        if pooling == "cls":
            vec = hidden[0]
            embedding_list, shape = vec.tolist(), list(vec.shape)
        elif pooling == "per_residue":
            embedding_list, shape = residue_states.tolist(), list(residue_states.shape)
        else:
            vec = residue_states.mean(dim=0)
            embedding_list, shape = vec.tolist(), list(vec.shape)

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
            "provenance": _build_esmc_provenance(self.model_id, self._device, elapsed_ms, self.seed),
            "message": f"Computed real {self.model_id} embeddings.",
        }

    def token_probabilities(self, sequence: str, temperature: float = 1.0) -> dict[str, Any]:
        t0 = time.perf_counter()
        if not self.is_configured:
            return self._disabled_response(t0, {"alphabet": STANDARD_ALPHABET, "positions": None, "matrix": None})

        import torch
        from esm.sdk.api import ESMProtein, LogitsConfig

        self._ensure_loaded()
        protein = ESMProtein(sequence=sequence)
        tok = self._model.tokenizer
        aa_ids = [tok.convert_tokens_to_ids(aa) for aa in STANDARD_ALPHABET]

        with torch.no_grad():
            tensor = self._model.encode(protein)
            logits = self._model.logits(tensor, LogitsConfig(sequence=True)).logits.sequence[0, 1 : 1 + len(sequence), :]
            probs = torch.softmax(logits[:, aa_ids] / float(temperature), dim=-1).detach().cpu()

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
            "provenance": _build_esmc_provenance(self.model_id, self._device, elapsed_ms, self.seed),
            "message": f"Computed real {self.model_id} 20 x L token probabilities.",
        }

    def score_mutations(self, sequence: str, mutations: list[dict[str, Any]]) -> dict[str, Any]:
        t0 = time.perf_counter()
        if not self.is_configured:
            return self._disabled_response(t0, {"mutation_scores": None})

        import torch
        from esm.sdk.api import ESMProtein, LogitsConfig

        self._ensure_loaded()
        tok = self._model.tokenizer
        scores: list[dict[str, Any]] = []
        position_log_probs = {}
        with torch.no_grad():
            for mut in mutations:
                pos = int(mut["position"])
                wt = str(mut["wildtype"]).upper()
                mt = str(mut["mutant"]).upper()
                if pos not in position_log_probs:
                    masked_seq = sequence[: pos - 1] + "_" + sequence[pos:]
                    tensor = self._model.encode(ESMProtein(sequence=masked_seq))
                    logits = self._model.logits(tensor, LogitsConfig(sequence=True)).logits.sequence[0, pos, :]
                    position_log_probs[pos] = torch.log_softmax(logits, dim=-1)
                log_probs = position_log_probs[pos]
                wt_lp = float(log_probs[tok.convert_tokens_to_ids(wt)].item())
                mt_lp = float(log_probs[tok.convert_tokens_to_ids(mt)].item())
                delta_lp = round(mt_lp - wt_lp, 4)
                scores.append({
                    "position": pos,
                    "wildtype": wt,
                    "mutant": mt,
                    "label": f"{wt}{pos}{mt}",
                    "wt_log_prob": round(wt_lp, 4),
                    "mt_log_prob": round(mt_lp, 4),
                    "delta_log_prob": delta_lp,
                    "fitness_class": classify_delta_logp(delta_lp),
                })

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "adapter_configured": True,
            "model_id": self.model_id,
            "mutation_scores": scores,
            "provenance": _build_esmc_provenance(self.model_id, self._device, elapsed_ms, self.seed),
            "message": f"Computed zero-shot {self.model_id} delta log P for {len(scores)} mutation(s).",
        }


esmc_adapter = ESMCAdapter()
