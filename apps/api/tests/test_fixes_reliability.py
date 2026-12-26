from pathlib import Path
from app.adapters.esm2 import ESM2Adapter
from app.adapters.esmc import ESMCAdapter
from app.services.catalog import list_models


def test_adapters_do_not_report_weights_loaded_before_inference():
    assert ESM2Adapter(enabled=True).weights_loaded is False
    assert ESMCAdapter(enabled=True).weights_loaded is False
    for m in list_models():
        assert m["runtime_status"] != "ready"


def test_catalog_never_claims_main_is_a_pinned_revision():
    for m in list_models():
        assert m["revision_hash"] != "main"
        assert m["revision_pinned"] is False


def test_cors_allows_x_api_key_header():
    main_src = Path(__file__).resolve().parents[1].joinpath("app/main.py").read_text(encoding="utf-8")
    assert "X-API-Key" in main_src


def test_standalone_worker_loop_exists():
    loop_file = Path(__file__).resolve().parents[1].joinpath("app/worker/loop.py")
    assert loop_file.is_file()
    assert "claim_next_queued_job" in loop_file.read_text(encoding="utf-8")
