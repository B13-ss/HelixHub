"""Live tests for Evolution Engine, Mutation Intelligence Engine & Orchestrator."""

from __future__ import annotations

import pytest

from app.services.evolution_intelligence import analyze_msa_conservation
from app.services.mutation_intelligence import analyze_mutations, parse_mutation_notation
from app.services.orchestrator import run_intelligence_pipeline

SAMPLE_SEQ = "MANITKGRGDGAAAAGKSTV"
SAMPLE_MSA = """>query
MANITKGRGDGAAAAGKSTV
>hit1
MANITKGRGDGAAAAGKSTV
>hit2
MANIaaTKGRGDGAAAAGKSTV
>hit3
MAKILKGRGDGAAAAGKSTV
"""
SAMPLE_PDB = """HEADER    ALPHAFOLD MONOMER V2.0 PREDICTION
ATOM      1  CA  MET A   1       0.000   0.000   0.000  1.00 95.00           C
ATOM      2  CA  ALA A   2       3.800   0.000   0.000  1.00 92.00           C
ATOM      3  CA  ASN A   3       7.600   0.000   0.000  1.00 90.00           C
ATOM      4  CA  ILE A   4      11.400   0.000   0.000  1.00 88.00           C
ATOM      5  CA  THR A   5      15.200   0.000   0.000  1.00 85.00           C
ATOM      6  CA  LYS A   6      19.000   0.000   0.000  1.00 80.00           C
ATOM      7  CA  GLY A   7      22.800   0.000   0.000  1.00 75.00           C
ATOM      8  CA  ARG A   8      26.600   0.000   0.000  1.00 70.00           C
ATOM      9  CA  GLY A   9      30.400   0.000   0.000  1.00 68.00           C
ATOM     10  CA  ASP A  10      34.200   0.000   0.000  1.00 66.00           C
"""


def test_parse_mutation_notation():
    assert parse_mutation_notation("R78W") == {"wildtype": "R", "position": 78, "mutant": "W"}
    with pytest.raises(ValueError):
        parse_mutation_notation("invalid")


def test_msa_conservation_strips_a3m_insertions():
    evo = analyze_msa_conservation(SAMPLE_MSA, target_positions=[1, 3, 8])
    assert evo["alignment_depth"] == 4
    by_pos = {c["position"]: c for c in evo["columns"]}
    assert by_pos[1]["conservation_score"] == 1.0  # all M
    assert by_pos[8]["conservation_score"] == 1.0  # all R
    assert by_pos[3]["conservation_score"] < 1.0   # N vs K


def test_mutation_intelligence_separates_evidence_and_detects_motif_loss():
    report = analyze_mutations(
        SAMPLE_SEQ,
        ["N3P", "R8W"],
        structure_text=SAMPLE_PDB,
        msa_text=SAMPLE_MSA,
        experimental_measurements={"R8W": -2.4},
    )
    assert len(report["mutations"]) == 2
    assert report["neural_model"]["adapter_configured"] is False

    n3p = report["mutations"][0]
    lost_ids = {m["id"] for m in n3p["evidence"]["deterministic_computation"]["motifs_lost"]}
    assert "PS00001" in lost_ids  # N3P disrupts N-glycosylation NITK
    assert n3p["evidence"]["computational_prediction"] is None
    assert n3p["evidence"]["experimental_evidence"] is None

    r8w = report["mutations"][1]
    assert r8w["evidence"]["experimental_evidence"]["value"] == -2.4
    assert r8w["evidence"]["deterministic_computation"]["structure_context"]["quality_metric_type"] == "plddt"
    assert r8w["evidence"]["deterministic_computation"]["evolution_context"]["conservation_score"] == 1.0
    assert len(report["limitations"]) >= 1


def test_orchestrator_runs_unified_pipeline():
    res = run_intelligence_pipeline(
        SAMPLE_SEQ,
        mutations=["R8W"],
        structure_text=SAMPLE_PDB,
        msa_text=SAMPLE_MSA,
    )
    assert res["engines_executed"]["sequence_intelligence"] is True
    assert res["engines_executed"]["structure_intelligence"] is True
    assert res["engines_executed"]["evolution_intelligence"] is True
    assert res["engines_executed"]["mutation_intelligence"] is True
    assert res["engines_executed"]["neural_inference"] is False
    assert res["input_sequence_sha256"] == res["sequence"]["sequence_sha256"]
