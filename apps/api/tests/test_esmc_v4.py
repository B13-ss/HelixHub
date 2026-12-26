from app.adapters.esmc import ESMCAdapter, resolve_esmc_name
from app.services.catalog import find_model
from app.worker.runner import get_adapter_for_model


def test_esmc_catalog_entries():
    for mid in ("esmc-300m", "esmc-600m"):
        spec = find_model(mid)
        assert spec is not None
        assert spec["provider"] == "EvolutionaryScale"
        assert spec["runtime_status"] in ("ready", "weights_not_mounted")


def test_esmc_adapter_disabled_contract():
    adapter = ESMCAdapter(model_id="esmc-300m", enabled=False)
    assert resolve_esmc_name("esmc-300m") == "esmc_300m"
    assert resolve_esmc_name("esmc-600m") == "esmc_600m"
    out = adapter.score_mutations("MKWV", [{"position": 1, "wildtype": "M", "mutant": "A"}])
    assert out["adapter_configured"] is False
    assert out["mutation_scores"] is None
    assert out["provenance"]["seed"] == 42


def test_worker_routes_esmc_vs_esm2():
    assert isinstance(get_adapter_for_model("esmc-300m"), ESMCAdapter)
    assert isinstance(get_adapter_for_model("esmc-600m"), ESMCAdapter)
    assert not isinstance(get_adapter_for_model("esm2-t6-8m"), ESMCAdapter)
