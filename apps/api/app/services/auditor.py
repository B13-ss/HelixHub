"""VenusRAR-inspired deterministic variant auditor.

Cross-checks point mutations against exact physicochemical and structural
heuristics (charge flip, hydropathy jump, BLOSUM62 penalty, cysteine disulfide
loss, proline/glycine backbone effects, local helix-window context) and optional
neural delta_log_prob scores. Flags statistical-vs-physical disagreements where
a mutation looks statistically neutral (e.g. |delta_log_prob| < 1.5) yet carries
strong biophysical risk.
"""

from __future__ import annotations

from typing import Any
from app.biophysics import HELIX_FAVORING, compute_mutation_deltas


def _local_helix_context(sequence: str, position: int, window: int = 3) -> bool:
    idx = position - 1
    lo = max(0, idx - window)
    hi = min(len(sequence), idx + window + 1)
    segment = sequence[lo:hi]
    if not segment:
        return False
    helix_frac = sum(1 for aa in segment if aa in HELIX_FAVORING) / len(segment)
    return helix_frac >= 0.55


def audit_mutations(
    sequence: str,
    mutations: list[dict[str, Any]],
    mutation_scores: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Audit staged point mutations combining biophysics with optional neural delta_log_prob."""
    seq = "".join(sequence.split()).upper()
    deltas = compute_mutation_deltas(seq, mutations)
    score_by_label = {s["label"]: s for s in (mutation_scores or [])}

    reports: list[dict[str, Any]] = []
    for d in deltas:
        label = d["label"]
        pos = d["position"]
        wt = d["wildtype"]
        mt = d["mutant"]
        b62 = d.get("blosum62_score")
        flags: list[str] = []
        severity = 0

        if wt == "C":
            flags.append("loss_of_cysteine_disulfide_risk")
            severity += 3
        elif mt == "C":
            flags.append("introduced_cysteine_aggregation_risk")
            severity += 1

        if mt == "P" and _local_helix_context(seq, pos):
            flags.append("proline_in_helix_favoring_window")
            severity += 3
        elif mt == "P":
            flags.append("proline_backbone_rigidity")
            severity += 1

        if mt == "G" and wt != "G":
            flags.append("glycine_entropy_increase")
            severity += 1

        if abs(d["delta_charge_ph7"]) >= 1.5:
            flags.append("charge_reversal")
            severity += 2
        elif abs(d["delta_charge_ph7"]) >= 0.8:
            flags.append("net_charge_shift")
            severity += 1

        if abs(d["delta_hydropathy"]) >= 4.0:
            flags.append("extreme_hydropathy_shift")
            severity += 2
        elif abs(d["delta_hydropathy"]) >= 2.5:
            flags.append("moderate_hydropathy_shift")
            severity += 1

        if b62 is not None and b62 <= -3:
            flags.append(f"rare_evolutionary_substitution_blosum62_{b62}")
            severity += 2
        elif b62 is not None and b62 <= -1:
            flags.append(f"unfavorable_blosum62_{b62}")
            severity += 1

        # Combine with optional neural delta_log_prob (VenusRAR disagreement detection)
        neural = score_by_label.get(label)
        delta_lp = neural["delta_log_prob"] if neural else None
        disagreement = False

        if delta_lp is not None:
            if delta_lp <= -1.5:
                flags.append("neural_deleterious_score")
                severity += 2
            elif delta_lp > -1.0 and severity >= 3:
                disagreement = True
                flags.append("statistical_vs_physical_disagreement")

        if severity >= 5:
            risk_level = "critical"
        elif severity >= 3:
            risk_level = "high"
        elif severity >= 1:
            risk_level = "moderate"
        else:
            risk_level = "low"

        rationale_parts: list[str] = [
            f"{label}: ΔMW={d['delta_mw_da']:+.2f} Da, ΔHydro={d['delta_hydropathy']:+.2f}, ΔCharge={d['delta_charge_ph7']:+.2f}"
            + (f", BLOSUM62={b62}" if b62 is not None else "")
        ]
        if disagreement:
            rationale_parts.append(
                f"WARNING — Neural score (ΔlogP={delta_lp:+.2f}) appears permissive despite high biophysical risk ({', '.join(flags)})."
            )
        elif delta_lp is not None:
            rationale_parts.append(f"Neural score ΔlogP={delta_lp:+.2f} ({neural['fitness_class']}).")
        else:
            rationale_parts.append("Deterministic biophysics audit only (no neural weights mounted).")

        if not flags:
            rationale_parts.append("Conservative substitution with low structural disruption risk.")

        reports.append({
            "label": label,
            "position": pos,
            "wildtype": wt,
            "mutant": mt,
            "risk_level": risk_level,
            "severity_score": severity,
            "flags": flags,
            "disagreement_warning": disagreement,
            "delta_log_prob": delta_lp,
            "blosum62_score": b62,
            "rationale": " ".join(rationale_parts),
        })

    return reports
