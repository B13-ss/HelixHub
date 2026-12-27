from __future__ import annotations

import importlib.util
import os
from pathlib import Path
from typing import Any

import numpy as np

from app.core.config import settings
from app.training.schemas import TrainingConfig
from app.training.trainers import ridge_cpu


class TrainerUnavailableError(RuntimeError):
    """Raised only when the optional local ESM-2 runtime cannot run."""


def availability() -> dict[str, Any]:
    missing = []
    if not settings.helix_enable_local_esm:
        missing.append("HELIX_ENABLE_LOCAL_ESM=true")
    missing.extend(
        name for name in ("torch", "transformers") if importlib.util.find_spec(name) is None
    )
    model_id = settings.helix_esm_model_id
    hf_home = Path(os.getenv("HF_HOME", Path.home() / ".cache" / "huggingface"))
    cached = hf_home / "hub" / f"models--{model_id.replace('/', '--')}" / "snapshots"
    local = Path(model_id)
    has_weights = _contains_weights(local) or (
        cached.is_dir()
        and any(_contains_weights(snapshot) for snapshot in cached.iterdir() if snapshot.is_dir())
    )
    if not has_weights:
        missing.append(f"local model weights for {model_id} (downloads are disabled)")
    return {
        "id": "esm2_probe",
        "available": not missing,
        "status": "available" if not missing else "unavailable",
        "missing_requirements": missing,
        "evidence_class": "deterministic_computation",
    }


def _contains_weights(directory: Path) -> bool:
    if not directory.is_dir():
        return False
    has_config = (directory / "config.json").is_file()
    has_weights = any(directory.glob("*.safetensors")) or any(directory.glob("pytorch_model*.bin"))
    return has_config and has_weights


def embed_sequences(sequences: list[str]) -> np.ndarray:
    """Run real frozen ESM-2 embeddings from a local path/cache; never download weights."""
    status = availability()
    if not status["available"]:
        raise TrainerUnavailableError("; ".join(status["missing_requirements"]))
    import torch
    from transformers import AutoModel, AutoTokenizer

    model_id = settings.helix_esm_model_id
    load_options: dict[str, str | bool] = {"local_files_only": True}
    if settings.helix_esm_model_revision:
        load_options["revision"] = settings.helix_esm_model_revision
    tokenizer = AutoTokenizer.from_pretrained(model_id, **load_options)
    model = AutoModel.from_pretrained(model_id, **load_options)
    model.eval()
    outputs = []
    with torch.inference_mode():
        for sequence in sequences:
            tokens = tokenizer(sequence, return_tensors="pt", truncation=False)
            result = model(**tokens)
            mask = tokens["attention_mask"].bool()
            mask[:, 0] = False
            if mask.shape[1] > 1:
                mask[:, -1] = False
            residue_embeddings = result.last_hidden_state[mask].mean(dim=0)
            outputs.append(residue_embeddings.cpu().numpy())
    return np.asarray(outputs, dtype=np.float64)


def train(
    rows: list[dict],
    targets: np.ndarray,
    splits: dict[str, list[int]],
    config: TrainingConfig,
) -> dict[str, Any]:
    status = availability()
    if not status["available"]:
        raise RuntimeError("; ".join(status["missing_requirements"]))
    if any("wt_seq" in row for row in rows):
        raise ValueError(
            "ESM-2 probe currently accepts sequence datasets; mutation probes are not implemented."
        )
    embeddings = embed_sequences([row["sequence"] for row in rows])
    model = ridge_cpu.train(
        embeddings,
        targets,
        splits,
        config,
        [f"esm2_embedding_{index}" for index in range(embeddings.shape[1])],
    )
    model["trainer_id"] = "esm2_probe"
    model["base_model_id"] = settings.helix_esm_model_id
    model["base_model_revision"] = (
        settings.helix_esm_model_revision or "unknown-local-cache-revision"
    )
    model["limitations"].append("Embeddings are frozen; only the CPU prediction head was trained.")
    return model
