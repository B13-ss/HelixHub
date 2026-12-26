"""Validation tests for Sequence Intelligence, Structure Intelligence & Comparison engines."""

from __future__ import annotations

import math

from app.services.comparisons import compare_proteins
from app.services.sequence_intelligence import (
    analyze_sequence_intelligence,
    find_local_motifs,
    needleman_wunsch_align,
    shannon_entropy,
)
from app.services.structure_intelligence import (
    inspect_pdb_structure,
    kabsch_rmsd,
)


def _sample_pdb(
    residues: list[tuple[str, str, int, tuple[float, float, float]]],
    bfactor: float = 25.0,
    header: str = "",
) -> str:
    lines = [header] if header else []
    for i, (chain, res_name, res_seq, (x, y, z)) in enumerate(residues, 1):
        lines.append(
            f"ATOM  {i:5d}  CA  {res_name:>3s} {chain}{res_seq:4d}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00{bfactor:6.2f}           C"
        )
    return "\n".join(lines) + "\n"


def test_shannon_entropy_extremes():
    assert shannon_entropy("AAAAAAAAAA") == 0.0
    all_20 = "ACDEFGHIKLMNPQRSTVWY"
    assert abs(shannon_entropy(all_20) - math.log2(20)) < 1e-5


def test_local_motif_scanner_detects_known_motifs():
    seq = "MANITKGRGDGAAAAGKSTV"
    motifs = find_local_motifs(seq)
    ids = {m["id"] for m in motifs}
    assert "PS00001" in ids  # N-glycosylation
    assert "PS00016" in ids  # RGD
    assert "PS00017" in ids  # Walker A P-loop


def test_needleman_wunsch_identity_and_indel():
    same = needleman_wunsch_align("MKWVTFIS", "MKWVTFIS")
    assert same["identity_pct"] == 100.0
    assert same["coverage_pct"] == 100.0

    indel = needleman_wunsch_align("MKWVTFIS", "MKWVFIS")
    assert "-" in indel["aligned_b"]
    assert indel["identical_positions"] == 7


def test_kabsch_rmsd_invariant_to_rotation_and_translation():
    pts = [(0.0, 0.0, 0.0), (3.8, 0.0, 0.0), (3.8, 3.8, 0.0), (0.0, 3.8, 2.5)]
    transformed = [(-y + 10.0, x - 5.0, z + 7.0) for x, y, z in pts]
    assert kabsch_rmsd(pts, transformed) < 1e-5


def test_bfactor_vs_plddt_distinction():
    res = [("A", "ALA", 1, (0.0, 0.0, 0.0)), ("A", "GLY", 2, (3.8, 0.0, 0.0))]
    exp_pdb = _sample_pdb(res, bfactor=28.5, header="HEADER    X-RAY DIFFRACTION")
    exp_info = inspect_pdb_structure(exp_pdb)
    assert exp_info["quality_distribution"]["metric_type"] == "experimental_bfactor"
    assert exp_info["quality_distribution"]["mean_bfactor"] == 28.5
    assert "mean_plddt" not in exp_info["quality_distribution"]

    af_pdb = _sample_pdb(res, bfactor=92.5, header="HEADER    ALPHAFOLD MONOMER V2.0 PREDICTION")
    af_info = inspect_pdb_structure(af_pdb)
    assert af_info["quality_distribution"]["metric_type"] == "plddt"
    assert af_info["quality_distribution"]["fraction_very_high_ge_90"] == 1.0


def test_chain_aware_contacts():
    residues = [
        ("A", "MET", 1, (0.0, 0.0, 0.0)),
        ("A", "LYS", 2, (3.8, 0.0, 0.0)),
        ("A", "TRP", 7, (5.0, 0.0, 0.0)),   # intra-chain contact with A:1 (sep=6, dist=5.0)
        ("B", "GLY", 1, (0.0, 4.0, 0.0)),   # inter-chain contact with A:1, A:2, A:7
    ]
    pdb = _sample_pdb(residues)
    info = inspect_pdb_structure(pdb, contact_cutoff_angstrom=8.0, min_seq_separation=6, focus_residue=1, focus_chain="A")
    assert info["contacts"]["intra_chain_contact_count"] == 1
    assert info["contacts"]["inter_chain_contact_count"] == 3
    assert info["focus_residue_context"]["intra_chain_neighbors"] == 2  # A:2 and A:7
    assert info["focus_residue_context"]["inter_chain_neighbors"] == 1  # B:1


def test_sequence_aligned_rmsd_handles_leading_insertion():
    # Structure B has an extra leading N-terminal residue (GLY) before the exact same rotated fold!
    pts = [
        ("MET", (0.0, 0.0, 0.0)),
        ("LYS", (3.8, 0.0, 0.0)),
        ("TRP", (3.8, 3.8, 0.0)),
        ("VAL", (0.0, 3.8, 2.5)),
        ("THR", (0.0, 0.0, 5.0)),
    ]
    res_a = [("A", rn, i + 1, c) for i, (rn, c) in enumerate(pts)]
    res_b = [("A", "GLY", 1, (99.0, 99.0, 99.0))] + [
        ("A", rn, i + 2, (-c[1] + 5.0, c[0] + 2.0, c[2])) for i, (rn, c) in enumerate(pts)
    ]
    pdb_a = _sample_pdb(res_a)
    pdb_b = _sample_pdb(res_b)

    comp = compare_proteins("MKWVT", "GMKWVT", pdb_a=pdb_a, pdb_b=pdb_b)
    sc = comp["structure_comparison"]
    assert sc["aligned_ca_pairs"] == 5
    # Must match the rotated core (RMSD ~ 0.0), NOT the misaligned leading GLY!
    assert sc["rmsd_angstrom"] < 1e-4
    assert sc["tm_score_norm_a"] > 0.99


def test_mmcif_parser_supported():
    mmcif = """data_TEST
loop_
_atom_site.group_PDB
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.auth_asym_id
_atom_site.auth_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.B_iso_or_equiv
ATOM CA MET A 1 0.0 0.0 0.0 95.0
ATOM CA LYS A 2 3.8 0.0 0.0 88.0
ATOM CA TRP A 3 7.6 0.0 0.0 72.0
"""
    info = inspect_pdb_structure(mmcif, bfactor_mode="plddt")
    assert info["format"] == "mmcif"
    assert info["ca_residue_count"] == 3
    assert info["quality_distribution"]["metric_type"] == "plddt"
    assert info["quality_distribution"]["mean_plddt"] == 85.0
