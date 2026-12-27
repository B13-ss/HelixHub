"""Structured Vertical AI Model Catalog across specialized bioinformatics domains (v1.5.1).

Replaces generic LLM Copilot chat with task-specific scientific foundation models.
Never fabricates runtime readiness: unmounted models strictly report 'weights_not_mounted'.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class VerticalModelEntry:
    model_id: str
    name: str
    domain: str
    family: str
    primary_task: str
    supported_tasks: tuple[str, ...]
    provider: str
    repo_or_source: str
    license: str
    license_review_required: bool
    cpu_compatible: bool
    recommended_hardware: str
    parameter_count: str
    input_modalities: tuple[str, ...]
    output_modalities: tuple[str, ...]
    limitations: tuple[str, ...]
    adapter_status: str = "planned"  # implemented_optional | planned


VERTICAL_AI_MODELS: tuple[VerticalModelEntry, ...] = (
    # --- Protein Language Models ---
    VerticalModelEntry(
        model_id="esm2-t6-8m",
        name="ESM-2 (8M)",
        domain="protein",
        family="protein_language_model",
        primary_task="protein_embedding",
        supported_tasks=("protein_embedding", "token_probabilities", "mutation_scoring"),
        provider="Meta AI",
        repo_or_source="facebook/esm2_t6_8M_UR50D",
        license="MIT",
        license_review_required=False,
        cpu_compatible=True,
        recommended_hardware="CPU (2 GB RAM) or GPU",
        parameter_count="8M",
        input_modalities=("protein_sequence",),
        output_modalities=("embedding", "token_prob_matrix", "delta_log_prob"),
        limitations=("Max 1022 residues.", "Smaller capacity yields weaker zero-shot correlation than 650M/ESMC."),
        adapter_status="implemented_optional",
    ),
    VerticalModelEntry(
        model_id="esm2_t33_650M_UR50D",
        name="ESM-2 (650M)",
        domain="protein",
        family="protein_language_model",
        primary_task="mutation_scoring",
        supported_tasks=("protein_embedding", "token_probabilities", "mutation_scoring"),
        provider="Meta AI",
        repo_or_source="facebook/esm2_t33_650M_UR50D",
        license="MIT",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (8+ GB VRAM recommended)",
        parameter_count="650M",
        input_modalities=("protein_sequence",),
        output_modalities=("embedding", "token_prob_matrix", "delta_log_prob"),
        limitations=("Max 1022 residues.", "Zero-shot scores are computational predictions, not clinical classifications."),
        adapter_status="implemented_optional",
    ),
    VerticalModelEntry(
        model_id="esmc-300m",
        name="ESMC (300M)",
        domain="protein",
        family="protein_language_model",
        primary_task="protein_embedding",
        supported_tasks=("protein_embedding", "token_probabilities", "mutation_scoring"),
        provider="EvolutionaryScale",
        repo_or_source="EvolutionaryScale/esmc-300m-2024-12",
        license="Cambrian Open License",
        license_review_required=True,
        cpu_compatible=True,
        recommended_hardware="CPU or GPU (4+ GB VRAM)",
        parameter_count="300M",
        input_modalities=("protein_sequence",),
        output_modalities=("embedding", "token_prob_matrix", "delta_log_prob"),
        limitations=("Requires `esm` package and license review prior to commercial redistribution.",),
        adapter_status="implemented_optional",
    ),
    VerticalModelEntry(
        model_id="vesm-35m",
        name="VESM (35M Distilled)",
        domain="protein",
        family="protein_language_model",
        primary_task="mutation_scoring",
        supported_tasks=("protein_embedding", "token_probabilities", "mutation_scoring"),
        provider="Nature Methods (2026)",
        repo_or_source="vesm/VESM-35M",
        license="MIT",
        license_review_required=True,
        cpu_compatible=True,
        recommended_hardware="CPU (2 GB RAM)",
        parameter_count="35M",
        input_modalities=("protein_sequence",),
        output_modalities=("embedding", "delta_log_prob"),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
    # --- Structure Prediction ---
    VerticalModelEntry(
        model_id="boltz-1",
        name="Boltz-1",
        domain="structure",
        family="biomolecular_structure_prediction",
        primary_task="structure_prediction",
        supported_tasks=("structure_prediction", "complex_prediction"),
        provider="MIT Jameel Clinic",
        repo_or_source="jwohlwend/boltz",
        license="MIT",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (16–24 GB VRAM)",
        parameter_count="open-weights",
        input_modalities=("protein_sequence", "ligand_smiles", "msa"),
        output_modalities=("mmcif_structure", "plddt", "pae"),
        limitations=("Predicted structures require pLDDT/PAE quality inspection.", "Adapter not yet implemented."),
        adapter_status="planned",
    ),
    VerticalModelEntry(
        model_id="esmfold2",
        name="ESMFold2",
        domain="structure",
        family="biomolecular_structure_prediction",
        primary_task="structure_prediction",
        supported_tasks=("structure_prediction",),
        provider="Biohub",
        repo_or_source="Biohub/esmfold2",
        license="MIT",
        license_review_required=True,
        cpu_compatible=False,
        recommended_hardware="GPU (16–24 GB VRAM)",
        parameter_count="open-weights",
        input_modalities=("protein_sequence",),
        output_modalities=("pdb_structure", "plddt"),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
    # --- Inverse Folding & Sequence Design ---
    VerticalModelEntry(
        model_id="proteinmpnn",
        name="ProteinMPNN",
        domain="protein_design",
        family="inverse_folding",
        primary_task="inverse_folding",
        supported_tasks=("inverse_folding", "sequence_design"),
        provider="Baker Lab (UW)",
        repo_or_source="dauparas/ProteinMPNN",
        license="MIT",
        license_review_required=False,
        cpu_compatible=True,
        recommended_hardware="CPU or GPU (4 GB VRAM)",
        parameter_count="1.7M",
        input_modalities=("pdb_structure",),
        output_modalities=("designed_sequences", "log_likelihood"),
        limitations=("Designs sequences for fixed backbones; experimental expression/activity validation required.", "Adapter not yet implemented."),
        adapter_status="planned",
    ),
    VerticalModelEntry(
        model_id="esm-if1",
        name="ESM-IF1",
        domain="protein_design",
        family="inverse_folding",
        primary_task="inverse_folding",
        supported_tasks=("inverse_folding", "structure_aware_mutation_scoring"),
        provider="Meta AI",
        repo_or_source="facebookresearch/esm",
        license="MIT",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (8+ GB VRAM)",
        parameter_count="142M",
        input_modalities=("pdb_structure", "protein_sequence"),
        output_modalities=("designed_sequences", "delta_log_prob"),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
    # --- Variant Effect & Evolution ---
    VerticalModelEntry(
        model_id="tranception",
        name="Tranception",
        domain="evolution",
        family="msa_augmented_plm",
        primary_task="mutation_scoring",
        supported_tasks=("mutation_scoring", "indel_scoring"),
        provider="OATML (Oxford)",
        repo_or_source="OATML-Markslab/Tranception",
        license="MIT",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (8–16 GB VRAM) + MSA",
        parameter_count="85M–700M",
        input_modalities=("protein_sequence", "msa"),
        output_modalities=("delta_log_prob",),
        limitations=("Best accuracy requires deep MSA retrieval.", "Adapter not yet implemented."),
        adapter_status="planned",
    ),
    # --- Genomics / DNA Foundation Models ---
    VerticalModelEntry(
        model_id="nucleotide-transformer-500m",
        name="Nucleotide Transformer (500M)",
        domain="genomics",
        family="dna_foundation_model",
        primary_task="dna_variant_effect",
        supported_tasks=("dna_embedding", "dna_variant_effect", "promoter_prediction"),
        provider="InstaDeep / NVIDIA",
        repo_or_source="InstaDeepAI/nucleotide-transformer-500m-human-ref",
        license="CC-BY-NC-SA-4.0 (verify variant)",
        license_review_required=True,
        cpu_compatible=False,
        recommended_hardware="GPU (8+ GB VRAM)",
        parameter_count="500M",
        input_modalities=("dna_sequence",),
        output_modalities=("embedding", "variant_score"),
        limitations=("License review required for commercial use.", "Adapter not yet implemented."),
        adapter_status="planned",
    ),
    VerticalModelEntry(
        model_id="hyenadna-tiny",
        name="HyenaDNA (Tiny 1k)",
        domain="genomics",
        family="dna_state_space_model",
        primary_task="dna_embedding",
        supported_tasks=("dna_embedding", "regulatory_classification"),
        provider="HazyResearch",
        repo_or_source="LongSafari/hyenadna-tiny-1k-seqlen-hf",
        license="Apache-2.0",
        license_review_required=False,
        cpu_compatible=True,
        recommended_hardware="CPU or GPU (4 GB VRAM)",
        parameter_count="1.6M",
        input_modalities=("dna_sequence",),
        output_modalities=("embedding",),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
    # --- Single-Cell & Transcriptomics ---
    VerticalModelEntry(
        model_id="geneformer",
        name="Geneformer",
        domain="single_cell",
        family="single_cell_foundation_model",
        primary_task="single_cell_annotation",
        supported_tasks=("cell_embedding", "single_cell_annotation", "in_silico_perturbation"),
        provider="Theodoris Lab",
        repo_or_source="ctheodoris/Geneformer",
        license="Apache-2.0",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (12+ GB VRAM)",
        parameter_count="10M–95M",
        input_modalities=("h5ad_expression_matrix",),
        output_modalities=("cell_embedding", "perturbation_shift"),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
    # --- Drug Discovery ---
    VerticalModelEntry(
        model_id="diffdock",
        name="DiffDock",
        domain="drug_discovery",
        family="molecular_docking",
        primary_task="ligand_docking",
        supported_tasks=("ligand_docking", "binding_pose_prediction"),
        provider="MIT CSAIL",
        repo_or_source="gcorso/DiffDock",
        license="MIT",
        license_review_required=False,
        cpu_compatible=False,
        recommended_hardware="GPU (8–16 GB VRAM)",
        parameter_count="20M",
        input_modalities=("pdb_structure", "ligand_smiles"),
        output_modalities=("sdf_poses", "confidence_score"),
        limitations=("Predicts binding poses, not guaranteed binding affinity or efficacy.", "Adapter not yet implemented."),
        adapter_status="planned",
    ),
    VerticalModelEntry(
        model_id="chemberta-2",
        name="ChemBERTa-2",
        domain="drug_discovery",
        family="molecular_language_model",
        primary_task="molecular_property_prediction",
        supported_tasks=("molecular_embedding", "molecular_property_prediction"),
        provider="DeepChem",
        repo_or_source="DeepChem/ChemBERTa-77M-MLM",
        license="MIT",
        license_review_required=False,
        cpu_compatible=True,
        recommended_hardware="CPU (2 GB RAM) or GPU",
        parameter_count="3M–44M",
        input_modalities=("ligand_smiles",),
        output_modalities=("embedding", "property_score"),
        limitations=("Adapter not yet implemented in HelixHub.",),
        adapter_status="planned",
    ),
)


def _runtime_status_for(entry: VerticalModelEntry) -> str:
    """Honestly reflect live runtime state without fabricating readiness."""
    if entry.adapter_status != "implemented_optional":
        return "weights_not_mounted"
    try:
        from app.adapters.esm2 import esm2_adapter
        from app.adapters.esmc import esmc_adapter
    except ImportError:
        return "weights_not_mounted"

    mid = entry.model_id.lower()
    if mid.startswith("esmc"):
        if esmc_adapter.weights_loaded:
            return "ready"
        return "configured_unverified" if esmc_adapter.is_configured else "weights_not_mounted"
    if mid.startswith("esm2"):
        if esm2_adapter.weights_loaded:
            return "ready"
        return "configured_unverified" if esm2_adapter.is_configured else "weights_not_mounted"
    return "weights_not_mounted"


def serialize_vertical_model(entry: VerticalModelEntry) -> dict[str, Any]:
    data = asdict(entry)
    data["supported_tasks"] = list(entry.supported_tasks)
    data["input_modalities"] = list(entry.input_modalities)
    data["output_modalities"] = list(entry.output_modalities)
    data["limitations"] = list(entry.limitations)
    data["runtime_status"] = _runtime_status_for(entry)
    data["evidence_category"] = "computational_prediction"
    return data


def list_vertical_models(
    *,
    domain: str | None = None,
    task: str | None = None,
    cpu_compatible: bool | None = None,
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for entry in VERTICAL_AI_MODELS:
        if domain and entry.domain != domain:
            continue
        if task and task not in entry.supported_tasks and entry.primary_task != task:
            continue
        if cpu_compatible is not None and entry.cpu_compatible != cpu_compatible:
            continue
        items.append(serialize_vertical_model(entry))
    return items


def find_vertical_model(model_id: str) -> dict[str, Any] | None:
    for entry in VERTICAL_AI_MODELS:
        if entry.model_id == model_id:
            return serialize_vertical_model(entry)
    return None


def summarize_vertical_domains() -> list[dict[str, Any]]:
    buckets: dict[str, dict[str, Any]] = {}
    for entry in VERTICAL_AI_MODELS:
        b = buckets.setdefault(
            entry.domain,
            {
                "domain": entry.domain,
                "model_count": 0,
                "implemented_optional_count": 0,
                "cpu_compatible_count": 0,
                "tasks": set(),
            },
        )
        b["model_count"] += 1
        if entry.adapter_status == "implemented_optional":
            b["implemented_optional_count"] += 1
        if entry.cpu_compatible:
            b["cpu_compatible_count"] += 1
        b["tasks"].update(entry.supported_tasks)

    return [
        {
            **b,
            "tasks": sorted(b["tasks"]),
        }
        for b in buckets.values()
    ]


def recommend_vertical_models(
    task: str,
    *,
    has_gpu: bool = False,
    allow_license_review: bool = True,
) -> list[dict[str, Any]]:
    """Deterministic rule-based Vertical AI recommender (zero LLM hallucinations)."""
    candidates = [
        e
        for e in VERTICAL_AI_MODELS
        if task in e.supported_tasks or e.primary_task == task
    ]
    if not has_gpu:
        candidates = [e for e in candidates if e.cpu_compatible]
    if not allow_license_review:
        candidates = [e for e in candidates if not e.license_review_required]

    # Rank implemented optional adapters first, then permissive non-review licenses
    candidates.sort(
        key=lambda e: (
            0 if e.adapter_status == "implemented_optional" else 1,
            0 if not e.license_review_required else 1,
            0 if e.cpu_compatible else 1,
            e.name,
        )
    )
    return [serialize_vertical_model(e) for e in candidates]
