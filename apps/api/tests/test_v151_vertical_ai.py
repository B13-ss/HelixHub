"""v1.5.1 tests verifying Copilot removal and Vertical AI registry/recommender."""

from __future__ import annotations

from pathlib import Path

from app import __version__
from app.model_runtime.vertical_catalog import (
    find_vertical_model,
    list_vertical_models,
    recommend_vertical_models,
    summarize_vertical_domains,
)


def test_version_is_151_alpha():
    assert __version__ in ("1.5.1-alpha", "1.5.2-alpha")


def test_copilot_completely_removed_from_api():
    api_dir = Path(__file__).resolve().parents[1] / "app"
    assert not (api_dir / "api" / "routes" / "copilot.py").exists()
    for py_file in api_dir.rglob("*.py"):
        text = py_file.read_text(encoding="utf-8")
        assert "copilot.router" not in text, f"Found stale copilot.router in {py_file}"
        assert "gemini_api_key" not in text, f"Found stale gemini_api_key in {py_file}"


def test_vertical_ai_domains_and_honest_statuses():
    domains = summarize_vertical_domains()
    names = {d["domain"] for d in domains}
    assert {
        "protein",
        "structure",
        "protein_design",
        "evolution",
        "genomics",
        "single_cell",
        "drug_discovery",
    } <= names

    # Planned models must never claim ready/configured
    boltz = find_vertical_model("boltz-1")
    assert boltz is not None
    assert boltz["runtime_status"] == "weights_not_mounted"
    mpnn = find_vertical_model("proteinmpnn")
    assert mpnn is not None
    assert mpnn["cpu_compatible"] is True
    assert mpnn["runtime_status"] == "weights_not_mounted"


def test_vertical_ai_filters_and_deterministic_recommender():
    cpu_mut = recommend_vertical_models("mutation_scoring", has_gpu=False)
    assert cpu_mut
    assert all(m["cpu_compatible"] for m in cpu_mut)
    # Implemented optional adapter (ESM-2 8M) should rank ahead of planned models
    assert cpu_mut[0]["adapter_status"] == "implemented_optional"

    gpu_struct = recommend_vertical_models("structure_prediction", has_gpu=True)
    ids = {m["model_id"] for m in gpu_struct}
    assert "boltz-1" in ids and "esmfold2" in ids

    no_review_mut = recommend_vertical_models(
        "mutation_scoring", has_gpu=False, allow_license_review=False
    )
    assert all(not m["license_review_required"] for m in no_review_mut)

    drug_models = list_vertical_models(domain="drug_discovery")
    assert {m["model_id"] for m in drug_models} == {"diffdock", "chemberta-2"}


def test_main_registers_vertical_ai_router():
    main_src = (Path(__file__).resolve().parents[1] / "app" / "main.py").read_text(
        encoding="utf-8"
    )
    assert "vertical_ai.router" in main_src
    assert "platform.router" in main_src




def test_studio_copilot_view_replaced():
    repo_root = Path(__file__).resolve().parents[3]
    copilot_view = repo_root / "apps/studio/src/components/CopilotView.tsx"
    vertical_view = repo_root / "apps/studio/src/components/VerticalAIView.tsx"
    app_tsx = (repo_root / "apps/studio/src/App.tsx").read_text(encoding="utf-8")
    types_ts = (repo_root / "apps/studio/src/types.ts").read_text(encoding="utf-8")
    assert not copilot_view.exists(), "CopilotView.tsx should be removed"
    assert vertical_view.exists(), "VerticalAIView.tsx must exist"
    assert "'copilot'" not in app_tsx, "Stale copilot route in App.tsx"
    assert "'copilot'" not in types_ts, "Stale copilot NavSectionId in types.ts"
    assert "'vertical_ai'" in app_tsx and "'vertical_ai'" in types_ts
    print("  [PASS] studio_copilot_view_replaced")


if __name__ == "__main__":
    tests = [v for k, v in list(globals().items()) if k.startswith("test_") and callable(v)]
    for t in tests:
        t()
        print(f"PASS {t.__name__}")
    print(f"\nALL {len(tests)}/{len(tests)} v1.5.1 VERTICAL AI TESTS PASSED.")
