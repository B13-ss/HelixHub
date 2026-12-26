from app.services.auditor import audit_mutations
from app.services.catalog import find_model, list_models


def test_auditor_flags_cysteine_loss_and_proline_in_helix():
    seq = "EAAALRKCLLAMK"
    reports = audit_mutations(
        seq,
        [
            {"position": 8, "wildtype": "C", "mutant": "S"},
            {"position": 4, "wildtype": "A", "mutant": "P"},
        ],
    )
    by_label = {r["label"]: r for r in reports}
    assert "loss_of_cysteine_disulfide_risk" in by_label["C8S"]["flags"]
    assert by_label["C8S"]["risk_level"] in ("high", "critical")
    assert "proline_in_helix_favoring_window" in by_label["A4P"]["flags"]


def test_auditor_detects_statistical_vs_physical_disagreement():
    seq = "EAAALRKCLLAMK"
    reports = audit_mutations(
        seq,
        [{"position": 8, "wildtype": "C", "mutant": "S"}],
        mutation_scores=[{
            "label": "C8S",
            "delta_log_prob": -0.2,
            "fitness_class": "neutral",
        }],
    )
    assert reports[0]["disagreement_warning"] is True
    assert "statistical_vs_physical_disagreement" in reports[0]["flags"]
    assert "WARNING" in reports[0]["rationale"]


def test_catalog_contains_vesm_and_esmfold2_with_calibration_note():
    assert find_model("vesm-35m") is not None
    assert find_model("esmfold2") is not None
    assert len(list_models()) == 7
    for m in list_models():
        assert "calibration_note" in m and m["calibration_note"]
