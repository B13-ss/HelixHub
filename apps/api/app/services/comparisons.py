"""Pairwise protein comparison engine combining sequence, biophysics & aligned structure."""

from __future__ import annotations

import math
from typing import Any

from app.biophysics import compute_biophysics
from app.services.proteins import validate_protein_sequence
from app.services.sequence_intelligence import needleman_wunsch_align
from app.services.structure_intelligence import (
    extract_chain_sequence,
    kabsch_superpose,
    parse_structure_ca_atoms,
)


def _tm_score_from_distances(dists: list[float], target_length: int) -> float:
    """Standard Zhang-Skolnick TM-score formula over superposed aligned distances."""
    if target_length <= 0 or not dists:
        return 0.0
    d0 = 1.24 * ((target_length - 15) ** (1.0 / 3.0)) - 1.8 if target_length > 21 else 0.5
    d0 = max(d0, 0.5)
    total = sum(1.0 / (1.0 + (d / d0) ** 2) for d in dists)
    return round(total / target_length, 4)


def compare_proteins(
    seq_a: str,
    seq_b: str,
    pdb_a: str | None = None,
    pdb_b: str | None = None,
    chain_a: str | None = None,
    chain_b: str | None = None,
) -> dict[str, Any]:
    val_a = validate_protein_sequence(seq_a)
    val_b = validate_protein_sequence(seq_b)
    if not val_a["valid"]:
        raise ValueError("Invalid sequence A: " + val_a["message"])
    if not val_b["valid"]:
        raise ValueError("Invalid sequence B: " + val_b["message"])

    clean_a = val_a["normalized_sequence"]
    clean_b = val_b["normalized_sequence"]
    bio_a = compute_biophysics(clean_a)
    bio_b = compute_biophysics(clean_b)
    alignment = needleman_wunsch_align(clean_a, clean_b)

    structure_comparison = None
    if pdb_a and pdb_b:
        _, raw_ca_a = parse_structure_ca_atoms(pdb_a, fmt="auto")
        _, raw_ca_b = parse_structure_ca_atoms(pdb_b, fmt="auto")
        ch_a, struct_seq_a, atoms_a = extract_chain_sequence(raw_ca_a, chain_id=chain_a)
        ch_b, struct_seq_b, atoms_b = extract_chain_sequence(raw_ca_b, chain_id=chain_b)

        # Align chain residue sequences FIRST so RMSD compares corresponding atoms only
        struct_aln = needleman_wunsch_align(struct_seq_a, struct_seq_b)
        coords_a: list[tuple[float, float, float]] = []
        coords_b: list[tuple[float, float, float]] = []
        idx_a = 0
        idx_b = 0
        for ra, rb in zip(struct_aln["aligned_a"], struct_aln["aligned_b"]):
            if ra != "-" and rb != "-":
                a = atoms_a[idx_a]
                b = atoms_b[idx_b]
                coords_a.append((a["x"], a["y"], a["z"]))
                coords_b.append((b["x"], b["y"], b["z"]))
            if ra != "-":
                idx_a += 1
            if rb != "-":
                idx_b += 1

        if len(coords_a) >= 3:
            rmsd, dists = kabsch_superpose(coords_a, coords_b)
            tm_norm_a = _tm_score_from_distances(dists, len(atoms_a))
            tm_norm_b = _tm_score_from_distances(dists, len(atoms_b))
            structure_comparison = {
                "chain_a": ch_a,
                "chain_b": ch_b,
                "chain_a_length": len(atoms_a),
                "chain_b_length": len(atoms_b),
                "aligned_ca_pairs": len(coords_a),
                "sequence_alignment_identity_pct": struct_aln["identity_pct"],
                "rmsd_angstrom": rmsd,
                "tm_score_norm_a": tm_norm_a,
                "tm_score_norm_b": tm_norm_b,
                "method": "sequence_aligned_kabsch_superposition_ca",
                "note": "Residue correspondence established via Needleman-Wunsch (BLOSUM62) before Kabsch superposition; not a replacement for fold-only TM-align/US-align on low-identity (<20%) remote homologs.",
            }

    return {
        "sequence_a_sha256": val_a["sha256"],
        "sequence_b_sha256": val_b["sha256"],
        "alignment": alignment,
        "biophysics_deltas": {
            "delta_mw_da": round(bio_b["molecular_weight_da"] - bio_a["molecular_weight_da"], 3),
            "delta_isoelectric_point": round(bio_b["isoelectric_point"] - bio_a["isoelectric_point"], 3),
            "delta_gravy": round(bio_b["gravy"] - bio_a["gravy"], 4),
            "delta_net_charge_ph7": round(bio_b["net_charge_ph7"] - bio_a["net_charge_ph7"], 3),
            "delta_aromaticity": round(bio_b["aromaticity"] - bio_a["aromaticity"], 4),
        },
        "structure_comparison": structure_comparison,
    }
