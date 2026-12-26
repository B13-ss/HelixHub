"""Unified Mutation Intelligence Engine for HelixHub (incremental architecture).

Integrates:
1. Reference sequence validation & mutation notation parsing (e.g. "R78W", "K4R").
2. Wildtype vs. Mutant reconstruction & flanking sequence context.
3. Exact incremental biophysical deltas + BLOSUM62 substitution scores.
4. Exact local motif gain/loss audit (windowed PROSITE-style regex scan).
5. Optional structural neighborhood context (parsed once & indexed via cKDTree).
6. Optional evolutionary conservation context (A3M/FASTA MSA).
7. Optional neural zero-shot delta log P (ESM-2 / ESMC — strictly opt-in, never fabricated).
8. Optional experimental DMS comparison (user-provided only).
"""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from app.biophysics import (
    AA_MASS,
    KYTE_DOOLITTLE,
    PKA_CTERM,
    PKA_NEG,
    PKA_NTERM,
    PKA_POS,
    WATER_MASS,
    compute_biophysics,
    compute_mutation_deltas,
)
from app.services.evolution_intelligence import analyze_msa_conservation
from app.services.proteins import validate_protein_sequence
from app.services.sequence_intelligence import find_local_motifs, find_local_motifs_around
from app.services.structure_intelligence import StructureIndex, build_structure_index

MUTATION_RE = re.compile(r"^([A-Za-z])(\d+)([A-Za-z])$")

_POS_PKAS = tuple(PKA_POS.items())
_NEG_PKAS = tuple(PKA_NEG.items())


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


def _net_charge_from_counts(counts: dict[str, int], ph: float) -> float:
    """Exact net electrostatic charge using ionizable residue counts (O(1))."""
    charge = 1.0 / (1.0 + 10.0 ** (ph - PKA_NTERM))
    charge -= 1.0 / (1.0 + 10.0 ** (PKA_CTERM - ph))
    for aa, pka in _POS_PKAS:
        cnt = counts.get(aa, 0)
        if cnt:
            charge += cnt / (1.0 + 10.0 ** (ph - pka))
    for aa, pka in _NEG_PKAS:
        cnt = counts.get(aa, 0)
        if cnt:
            charge -= cnt / (1.0 + 10.0 ** (pka - ph))
    return charge


def _isoelectric_point_from_counts(counts: dict[str, int]) -> float:
    """Exact 40-step bisection pI solver operating on 7 ionizable residue counts (O(1))."""
    lo, hi = 0.0, 14.0
    for _ in range(40):
        mid = (lo + hi) / 2.0
        if _net_charge_from_counts(counts, mid) > 0:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2.0, 2)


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

    # Compute reference biophysics and exact incremental base quantities ONCE.
    wt_bio = compute_biophysics(wt_seq)
    std_residues = [aa for aa in wt_seq if aa in AA_MASS]
    wt_std_count = len(std_residues)
    wt_mw_sum = sum(AA_MASS[aa] for aa in std_residues)
    wt_kd_sum = sum(KYTE_DOOLITTLE[aa] for aa in std_residues)
    wt_counts = Counter(std_residues)

    ionizable_set = set(PKA_POS) | set(PKA_NEG)
    wt_ion_counts = {aa: wt_counts.get(aa, 0) for aa in ionizable_set}

    deltas = compute_mutation_deltas(wt_seq, parsed)
    delta_by_label = {d["label"]: d for d in deltas}

    # Compute WT motifs once for exact overlapping-position lookup.
    wt_motifs_all = find_local_motifs(wt_seq)
    wt_motifs_by_sig = {_motif_signature(m): m for m in wt_motifs_all}

    # Optional MSA conservation (computed once)
    msa_by_pos: dict[int, dict[str, Any]] = {}
    msa_summary: dict[str, Any] | None = None
    if msa_text:
        evo = analyze_msa_conservation(msa_text, target_positions=[m["position"] for m in parsed])
        msa_summary = {
            "alignment_depth": evo["alignment_depth"],
            "mean_conservation_score": evo["mean_conservation_score"],
        }
        msa_by_pos = {c["position"]: c for c in evo["columns"]}

    # Optional structure parsed & indexed ONCE for the entire mutation batch.
    struct_index: StructureIndex | None = None
    if structure_text:
        struct_index = build_structure_index(
            structure_text,
            bfactor_mode=bfactor_mode,
        )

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

    # Cache motif overlapping sets by position so multiple substitutions at the same site reuse WT motifs.
    wt_pos_motif_cache: dict[int, dict[tuple[str, int, int], dict[str, Any]]] = {}

    reports: list[dict[str, Any]] = []
    for m in parsed:
        pos = m["position"]
        wt_aa = m["wildtype"]
        mt_aa = m["mutant"]
        label = m["label"]

        # Exact incremental mutant biophysics (O(1))
        wt_in_std = wt_aa in AA_MASS
        mt_in_std = mt_aa in AA_MASS
        mt_std_count = wt_std_count - int(wt_in_std) + int(mt_in_std)
        if mt_std_count == 0:
            mt_mw = 0.0
            mt_gravy = 0.0
            mt_pi = 7.0
            mt_charge_7 = 0.0
        else:
            mt_mw_sum = wt_mw_sum - (AA_MASS[wt_aa] if wt_in_std else 0.0) + (AA_MASS[mt_aa] if mt_in_std else 0.0)
            mt_kd_sum = wt_kd_sum - (KYTE_DOOLITTLE[wt_aa] if wt_in_std else 0.0) + (KYTE_DOOLITTLE[mt_aa] if mt_in_std else 0.0)
            mt_mw = round(mt_mw_sum + WATER_MASS, 2)
            mt_gravy = round(mt_kd_sum / mt_std_count, 4)

            if wt_aa in ionizable_set or mt_aa in ionizable_set:
                mt_ion_counts = dict(wt_ion_counts)
                if wt_aa in ionizable_set and wt_in_std:
                    mt_ion_counts[wt_aa] -= 1
                if mt_aa in ionizable_set and mt_in_std:
                    mt_ion_counts[mt_aa] += 1
                mt_pi = _isoelectric_point_from_counts(mt_ion_counts)
                mt_charge_7 = round(_net_charge_from_counts(mt_ion_counts, 7.0), 2)
            else:
                mt_pi = wt_bio["isoelectric_point"]
                mt_charge_7 = wt_bio["net_charge_ph7"]

        # Flanking context (slice only local window instead of rebuilding full mutant string)
        left = max(0, pos - 1 - context_window)
        right = min(len(wt_seq), pos + context_window)
        wt_window = wt_seq[left:right]
        local_idx = (pos - 1) - left
        mt_window = wt_window[:local_idx] + mt_aa + wt_window[local_idx + 1 :]
        local_ctx = {
            "start": left + 1,
            "end": right,
            "wt_window": wt_window,
            "mt_window": mt_window,
        }

        # Exact local motif gain/loss check (only motifs overlapping `pos` can change)
        wt_overlapping = wt_pos_motif_cache.get(pos)
        if wt_overlapping is None:
            wt_overlapping = {
                sig: hit
                for sig, hit in wt_motifs_by_sig.items()
                if sig[1] <= pos <= sig[2]
            }
            wt_pos_motif_cache[pos] = wt_overlapping

        mt_seq_local = wt_seq[: pos - 1] + mt_aa + wt_seq[pos:]
        mt_overlapping = {
            _motif_signature(x): x
            for x in find_local_motifs_around(mt_seq_local, pos)
        }
        lost_motifs = [wt_overlapping[k] for k in sorted(set(wt_overlapping) - set(mt_overlapping))]
        gained_motifs = [mt_overlapping[k] for k in sorted(set(mt_overlapping) - set(wt_overlapping))]

        # Optional structural context (O(log N + k) query on pre-built index)
        struct_ctx = None
        if struct_index is not None:
            struct_ctx = {
                "format": struct_index.format,
                "quality_metric_type": struct_index.quality_distribution["metric_type"],
                "residue_context": struct_index.query_residue_context(
                    focus_residue=pos,
                    focus_chain=focus_chain,
                ),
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
            "wildtype": wt_aa,
            "mutant": mt_aa,
            "local_context": local_ctx,
            "evidence": {
                "deterministic_computation": {
                    "biophysics_delta": delta_by_label.get(label),
                    "mutant_biophysics_summary": {
                        "molecular_weight_da": mt_mw,
                        "isoelectric_point": mt_pi,
                        "gravy": mt_gravy,
                        "net_charge_ph7": mt_charge_7,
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
