"""Unified Mutation Intelligence Engine for HelixHub.

Integrates:
1. Reference sequence validation & mutation notation parsing (e.g. "R78W", "K4R").
2. Wildtype vs. Mutant reconstruction & flanking sequence context.
3. Exact biophysical deltas + BLOSUM62 substitution scores.
4. Motif gain/loss audit (local PROSITE-style regex scan).
5. Optional structural neighborhood context (PDB/mmCIF, chain-aware).
6. Optional evolutionary conservation context (A3M/FASTA MSA).
7. Optional neural zero-shot delta log P (ESM-2 / ESMC — strictly opt-in, never fabricated).
8. Optional experimental DMS comparison (user-provided only).
"""

from __future__ import annotations

import re
from typing import Any

from app.biophysics import compute_biophysics, compute_mutation_deltas
from app.services.evolution_intelligence import analyze_msa_conservation
from app.services.proteins import validate_protein_sequence
from app.services.sequence_intelligence import find_local_motifs
from app.services.structure_intelligence import inspect_pdb_structure

MUTATION_RE = re.compile(r"^([A-Za-z])(\d+)([A-Za-z])$")


def parse_mutation_notation(item: str | dict[str, Any]) -> dict[str, Any]:
    if isinstance(item, str):
        m = MUTATION_RE.match(item.strip())
        if not m:
            raise ValueError(f"Invalid mutation notation '{item}'. Expected format like 'R78W'.")
        wt, pos_s, mt = m.groups()
        return {"wildtype": wt.upper(), "position": int(pos_s), "mutant": mt.upper()}
    return {
        "wildtype": str(item["wildtype"]).upper(),
        "position": int(item["position"]),
        "mutant": str(item["mutant"]).upper(),
    }


def _motif_signature(motif: dict[str, Any]) -> tuple[str, int, int]:
    return (motif["id"], motif["start"], motif["end"])


def _select_adapter(model_id: str | None, enable_neural: bool):
    if not enable_neural or not model_id:
        return None
    if model_id.lower().startswith(("esmc", "evolutionaryscale/esmc")):
        from app.adapters.esmc import ESMCAdapter
        return ESMCAdapter(model_id=model_id)
    if model_id.lower().startswith(("esm2", "facebook/esm2")):
        from app.adapters.esm2 import ESM2Adapter
        return ESM2Adapter(model_id=model_id)
    return None


def analyze_mutations(
    sequence: str,
    mutations: list[str | dict[str, Any]],
    *,
    context_window: int = 5,
    structure_text: str | None = None,
    focus_chain: str | None = None,
    bfactor_mode: str = "auto",
    msa_text: str | None = None,
    model_id: str | None = None,
    enable_neural: bool = False,
    experimental_measurements: dict[str, float] | None = None,
) -> dict[str, Any]:
    val = validate_protein_sequence(sequence)
    if not val["valid"]:
        raise ValueError("Invalid reference sequence: " + val["message"])
    wt_seq = val["normalized_sequence"]
    if not mutations:
        raise ValueError("At least one mutation is required.")

    parsed: list[dict[str, Any]] = []
    for raw in mutations:
        m = parse_mutation_notation(raw)
        pos = m["position"]
        if pos < 1 or pos > len(wt_seq):
            raise ValueError(f"Mutation position {pos} out of bounds (1..{len(wt_seq)}).")
        actual_wt = wt_seq[pos - 1]
        if m["wildtype"] != actual_wt:
            raise ValueError(
                f"Wildtype mismatch at position {pos}: expected '{actual_wt}', got '{m['wildtype']}'."
            )
        if m["mutant"] == actual_wt:
            raise ValueError(f"Synonymous mutation '{actual_wt}{pos}{m['mutant']}' is not allowed.")
        m["label"] = f"{actual_wt}{pos}{m['mutant']}"
        parsed.append(m)

    wt_bio = compute_biophysics(wt_seq)
    deltas = compute_mutation_deltas(wt_seq, parsed)
    delta_by_label = {d["label"]: d for d in deltas}
    wt_motifs = {_motif_signature(m): m for m in find_local_motifs(wt_seq)}

    # Optional MSA conservation
    msa_by_pos: dict[int, dict[str, Any]] = {}
    msa_summary: dict[str, Any] | None = None
    if msa_text:
        evo = analyze_msa_conservation(msa_text, target_positions=[m["position"] for m in parsed])
        msa_summary = {
            "alignment_depth": evo["alignment_depth"],
            "mean_conservation_score": evo["mean_conservation_score"],
        }
        msa_by_pos = {c["position"]: c for c in evo["columns"]}

    # Optional neural zero-shot scoring (strictly real, never fabricated)
    neural_by_label: dict[str, dict[str, Any]] = {}
    neural_meta: dict[str, Any] = {
        "requested": enable_neural,
        "model_id": model_id,
        "adapter_configured": False,
        "provenance": None,
        "message": "Neural scoring not requested or adapter disabled.",
    }
    adapter = _select_adapter(model_id, enable_neural)
    if adapter is not None:
        scored = adapter.score_mutations(wt_seq, parsed)
        neural_meta = {
            "requested": True,
            "model_id": scored.get("model_id", model_id),
            "adapter_configured": bool(scored.get("adapter_configured")),
            "provenance": scored.get("provenance"),
            "message": scored.get("message", ""),
        }
        if scored.get("adapter_configured") and scored.get("mutation_scores"):
            neural_by_label = {s["label"]: s for s in scored["mutation_scores"]}

    # Build per-mutation evidence reports
    reports: list[dict[str, Any]] = []
    for m in parsed:
        pos = m["position"]
        label = m["label"]
        mt_seq = wt_seq[: pos - 1] + m["mutant"] + wt_seq[pos:]
        mt_bio = compute_biophysics(mt_seq)

        # Flanking context
        left = max(0, pos - 1 - context_window)
        right = min(len(wt_seq), pos + context_window)
        local_ctx = {
            "start": left + 1,
            "end": right,
            "wt_window": wt_seq[left:right],
            "mt_window": mt_seq[left:right],
        }

        # Motif gain/loss check
        mt_motifs = {_motif_signature(x): x for x in find_local_motifs(mt_seq)}
        lost_motifs = [wt_motifs[k] for k in sorted(set(wt_motifs) - set(mt_motifs))]
        gained_motifs = [mt_motifs[k] for k in sorted(set(mt_motifs) - set(wt_motifs))]

        # Optional structural context
        struct_ctx = None
        if structure_text:
            s_info = inspect_pdb_structure(
                structure_text,
                focus_residue=pos,
                focus_chain=focus_chain,
                bfactor_mode=bfactor_mode,
            )
            struct_ctx = {
                "format": s_info["format"],
                "quality_metric_type": s_info["quality_distribution"]["metric_type"],
                "residue_context": s_info["focus_residue_context"],
            }

        # Optional experimental measurement (user-supplied only)
        exp_val = None
        if experimental_measurements and label in experimental_measurements:
            exp_val = {
                "value": float(experimental_measurements[label]),
                "source": "user_provided_experimental_measurement",
            }

        reports.append({
            "label": label,
            "position": pos,
            "wildtype": m["wildtype"],
            "mutant": m["mutant"],
            "local_context": local_ctx,
            "evidence": {
                "deterministic_computation": {
                    "biophysics_delta": delta_by_label.get(label),
                    "mutant_biophysics_summary": {
                        "molecular_weight_da": mt_bio["molecular_weight_da"],
                        "isoelectric_point": mt_bio["isoelectric_point"],
                        "gravy": mt_bio["gravy"],
                        "net_charge_ph7": mt_bio["net_charge_ph7"],
                    },
                    "motifs_lost": lost_motifs,
                    "motifs_gained": gained_motifs,
                    "evolution_context": msa_by_pos.get(pos),
                    "structure_context": struct_ctx,
                },
                "computational_prediction": neural_by_label.get(label),
                "experimental_evidence": exp_val,
            },
        })

    limitations = [
        "Local biophysical deltas, BLOSUM62 scores, and regex motifs are deterministic heuristics, not proof of clinical or biological pathogenicity.",
    ]
    if not neural_meta["adapter_configured"]:
        limitations.append("Neural zero-shot delta log P was not computed (adapter disabled or weights unavailable).")
    if not structure_text:
        limitations.append("No 3D structure was supplied; structural burial and residue contact effects were not evaluated.")
    if not msa_text:
        limitations.append("No MSA was supplied; evolutionary conservation across homologs was not evaluated.")
    if not experimental_measurements:
        limitations.append("No experimental DMS measurements were supplied for calibration.")

    return {
        "reference_sequence_sha256": val["sha256"],
        "reference_length": len(wt_seq),
        "reference_biophysics": wt_bio,
        "msa_summary": msa_summary,
        "neural_model": neural_meta,
        "mutations": reports,
        "limitations": limitations,
    }
