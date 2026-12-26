from __future__ import annotations

from pydantic import BaseModel, Field
from app.adapters.esm2 import esm2_adapter
from app.adapters.esmc import esmc_adapter


class ModelSpec(BaseModel):
    model_id: str
    id: str
    name: str
    family: str
    task: str
    provider: str
    hf_repo_id: str
    revision_hash: str
    revision_pinned: bool = False
    parameter_count: str
    license: str
    supported_tasks: list[str]
    runtime_status: str = Field(description="ready, configured_unverified, or weights_not_mounted")
    hardware_requirements: str
    status: str
    description: str
    calibration_note: str = "Likelihoods from 35M–650M models are generally better calibrated for zero-shot scoring than ultra-large (>3B) models."
    license_review_required: bool = True


_BASE_REGISTRY: list[dict] = [
    {
        "model_id": "esm2-t6-8m",
        "id": "esm2-t6-8m",
        "name": "ESM-2 (8M)",
        "family": "protein-language-model",
        "task": "protein_embedding",
        "provider": "Meta AI",
        "hf_repo_id": "facebook/esm2_t6_8M_UR50D",
        "revision_hash": "unpinned",
        "parameter_count": "8M (~32 MB)",
        "license": "MIT",
        "supported_tasks": ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
        "hardware_requirements": "CPU (2 GB RAM) or GPU",
        "status": "catalog_only",
        "description": "Lightweight ESM-2 protein language model for fast CPU/GPU embeddings, heatmaps, and zero-shot scoring.",
        "license_review_required": False,
    },
    {
        "model_id": "esm2_t33_650M_UR50D",
        "id": "esm2_t33_650M_UR50D",
        "name": "ESM-2 (650M)",
        "family": "protein-language-model",
        "task": "protein_embedding",
        "provider": "Meta AI",
        "hf_repo_id": "facebook/esm2_t33_650M_UR50D",
        "revision_hash": "unpinned",
        "parameter_count": "650M (~2.5 GB)",
        "license": "MIT",
        "supported_tasks": ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
        "hardware_requirements": "GPU recommended (8+ GB VRAM)",
        "status": "catalog_only",
        "description": "Mid-sized protein language model widely used for embeddings, masked logits, and zero-shot variant effect scoring.",
        "license_review_required": False,
    },
    {
        "model_id": "esmc-300m",
        "id": "esmc-300m",
        "name": "ESMC (300M)",
        "family": "protein-language-model",
        "task": "protein_embedding",
        "provider": "EvolutionaryScale",
        "hf_repo_id": "EvolutionaryScale/esmc-300m-2024-12",
        "revision_hash": "unpinned",
        "parameter_count": "300M",
        "license": "Cambrian Open License",
        "supported_tasks": ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
        "hardware_requirements": "CPU or GPU (4+ GB VRAM)",
        "status": "catalog_only",
        "description": "Next-generation ESM Cambrian representation model; sharper and faster than ESM-2 at comparable scale.",
        "license_review_required": True,
    },
    {
        "model_id": "esmc-600m",
        "id": "esmc-600m",
        "name": "ESMC (600M)",
        "family": "protein-language-model",
        "task": "protein_embedding",
        "provider": "EvolutionaryScale",
        "hf_repo_id": "EvolutionaryScale/esmc-600m-2024-12",
        "revision_hash": "unpinned",
        "parameter_count": "600M",
        "license": "Cambrian Open License",
        "supported_tasks": ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
        "hardware_requirements": "GPU recommended (8+ GB VRAM)",
        "status": "catalog_only",
        "description": "High-capacity ESM Cambrian protein language model for embeddings, heatmaps, and zero-shot scoring.",
        "license_review_required": True,
    },
    {
        "model_id": "vesm-35m",
        "id": "vesm-35m",
        "name": "VESM (35M Distilled)",
        "family": "protein-language-model",
        "task": "protein_embedding",
        "provider": "Nature Methods (2026)",
        "hf_repo_id": "vesm/VESM-35M",
        "revision_hash": "unpinned",
        "parameter_count": "35M",
        "license": "MIT",
        "supported_tasks": ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
        "hardware_requirements": "CPU (2 GB RAM)",
        "status": "catalog_only",
        "description": "Co-distilled compact protein language model optimized for CPU-speed variant effect prediction without MSAs.",
        "calibration_note": "Compact distilled model designed to avoid the overconfidence trap observed in 15B-scale PLMs.",
        "license_review_required": True,
    },
    {
        "model_id": "esmfold2",
        "id": "esmfold2",
        "name": "ESMFold2 (Biohub 2026)",
        "family": "structure-prediction",
        "task": "structure_prediction",
        "provider": "Biohub",
        "hf_repo_id": "Biohub/esmfold2",
        "revision_hash": "unpinned",
        "parameter_count": "open-weights",
        "license": "MIT",
        "supported_tasks": ["structure_prediction"],
        "hardware_requirements": "GPU (16–24 GB VRAM)",
        "status": "catalog_only",
        "description": "Next-generation open-source complex & protein structure predictor released under MIT license via the esm package.",
        "calibration_note": "Structure confidence is reported via pLDDT / PAE, not sequence log-likelihoods.",
        "license_review_required": True,
    },
    {
        "model_id": "esmfold-v1",
        "id": "esmfold-v1",
        "name": "ESMFold",
        "family": "structure-prediction",
        "task": "structure_prediction",
        "provider": "Meta AI",
        "hf_repo_id": "facebook/esmfold_v1",
        "revision_hash": "unpinned",
        "parameter_count": "3B (~12 GB)",
        "license": "MIT",
        "supported_tasks": ["structure_prediction"],
        "hardware_requirements": "GPU (16–24 GB VRAM)",
        "status": "catalog_only",
        "description": "Single-sequence protein structure prediction model; adapter not mounted in this release.",
        "license_review_required": True,
    },
]


def _runtime_status_for(entry: dict) -> str:
    if entry["model_id"].startswith("esmc"):
        if esmc_adapter.weights_loaded:
            return "ready"
        return "configured_unverified" if esmc_adapter.is_configured else "weights_not_mounted"
    if "protein_embedding" in entry["supported_tasks"]:
        if esm2_adapter.weights_loaded:
            return "ready"
        return "configured_unverified" if esm2_adapter.is_configured else "weights_not_mounted"
    return "weights_not_mounted"


def list_models() -> list[dict]:
    items: list[dict] = []
    for raw in _BASE_REGISTRY:
        rev = raw["revision_hash"]
        is_pinned = len(rev) == 40 and all(ch in "0123456789abcdef" for ch in rev.lower())
        spec = ModelSpec(**raw, revision_pinned=is_pinned, runtime_status=_runtime_status_for(raw))
        items.append(spec.model_dump())
    return items


def find_model(model_id: str) -> dict | None:
    return next((m for m in list_models() if m["id"] == model_id or m["model_id"] == model_id), None)
