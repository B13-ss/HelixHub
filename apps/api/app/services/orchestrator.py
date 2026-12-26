"""Intelligence Orchestrator tying Sequence, Structure, Evolution, Mutation & AI engines."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.services.evolution_intelligence import analyze_msa_conservation
from app.services.mutation_intelligence import analyze_mutations
from app.services.sequence_intelligence import analyze_sequence_intelligence
from app.services.structure_intelligence import inspect_pdb_structure


def run_intelligence_pipeline(
    sequence: str,
    *,
    mutations: list[str | dict[str, Any]] | None = None,
    structure_text: str | None = None,
    focus_chain: str | None = None,
    bfactor_mode: str = "auto",
    msa_text: str | None = None,
    model_id: str | None = None,
    enable_neural: bool = False,
    experimental_measurements: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Run all requested scientific engines and return one reproducible evidence report."""
    timestamp = datetime.now(timezone.utc).isoformat()
    seq_report = analyze_sequence_intelligence(sequence)

    struct_report = None
    if structure_text:
        struct_report = inspect_pdb_structure(
            structure_text,
            focus_chain=focus_chain,
            bfactor_mode=bfactor_mode,
        )

    evo_report = None
    if msa_text:
        evo_report = analyze_msa_conservation(msa_text)

    mut_report = None
    if mutations:
        mut_report = analyze_mutations(
            sequence,
            mutations,
            structure_text=structure_text,
            focus_chain=focus_chain,
            bfactor_mode=bfactor_mode,
            msa_text=msa_text,
            model_id=model_id,
            enable_neural=enable_neural,
            experimental_measurements=experimental_measurements,
        )

    return {
        "orchestrator_version": "1.2.0-alpha",
        "executed_at_utc": timestamp,
        "input_sequence_sha256": seq_report["sequence_sha256"],
        "engines_executed": {
            "sequence_intelligence": True,
            "structure_intelligence": struct_report is not None,
            "evolution_intelligence": evo_report is not None,
            "mutation_intelligence": mut_report is not None,
            "neural_inference": bool(mut_report and mut_report["neural_model"]["adapter_configured"]),
        },
        "sequence": seq_report,
        "structure": struct_report,
        "evolution": evo_report,
        "mutations": mut_report,
    }
