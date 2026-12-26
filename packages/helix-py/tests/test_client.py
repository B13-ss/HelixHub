import json
import httpx
import pytest

from helix import HelixAPIError, HelixClient, validate_protein_sequence


def _make_client(handler) -> HelixClient:
    transport = httpx.MockTransport(handler)
    return HelixClient("http://test.helixhub.local", transport=transport)


def test_check_msa_cache_computes_sha256_and_queries_bundle():
    seq = "mkwv tfis\nllfl"
    expected_sha = validate_protein_sequence(seq).sha256

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url.path == f"/api/v1/msa/cache/{expected_sha}"
        assert request.url.params.get("database_bundle") == "uniref90_mgnify_pdb"
        return httpx.Response(
            200,
            json={
                "sequence_sha256": expected_sha,
                "database_bundle": "uniref90_mgnify_pdb",
                "cache_hit": False,
                "format": None,
                "depth": None,
                "artifact_uri": None,
                "created_at": None,
                "message": "No cached MSA artifact found.",
            },
        )

    with _make_client(handler) as client:
        data = client.check_msa_cache(seq)
    assert data["cache_hit"] is False
    assert data["sequence_sha256"] == expected_sha


def test_check_msa_cache_rejects_invalid_sequence_before_http():
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(500)

    with _make_client(handler) as client:
        with pytest.raises(ValueError, match="Invalid protein sequence"):
            client.check_msa_cache("ACD*EF")
    assert called is False


def test_submit_mutagenesis_prevalidates_bounds_and_wildtype():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    with _make_client(handler) as client:
        with pytest.raises(ValueError, match="out of bounds"):
            client.submit_mutagenesis("MKWV", [{"position": 10, "wildtype": "M", "mutant": "A"}])
        with pytest.raises(ValueError, match="Wildtype mismatch"):
            client.submit_mutagenesis("MKWV", [{"position": 1, "wildtype": "A", "mutant": "G"}])
        with pytest.raises(ValueError, match="Synonymous mutation"):
            client.submit_mutagenesis("MKWV", [{"position": 1, "wildtype": "M", "mutant": "M"}])


def test_submit_and_get_mutagenesis_job():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and request.url.path == "/api/v1/mutagenesis":
            captured.update(json.loads(request.content.decode()))
            return httpx.Response(
                202,
                json={
                    "id": "job-mut-123",
                    "status": "queued",
                    "model_id": captured["model_id"],
                    "sequence_sha256": validate_protein_sequence(captured["sequence"]).sha256,
                    "length": len(captured["sequence"]),
                    "mutations": captured["mutations"],
                    "outputs": captured["outputs"],
                    "artifact_uri": None,
                    "adapter_configured": False,
                    "message": "Queued.",
                },
            )
        if request.method == "GET" and request.url.path == "/api/v1/mutagenesis/job-mut-123":
            return httpx.Response(
                200,
                json={"id": "job-mut-123", "status": "queued", "adapter_configured": False},
            )
        return httpx.Response(404, json={"detail": "Not found"})

    with _make_client(handler) as client:
        created = client.submit_mutagenesis(
            "mkwvtfisll",
            [{"position": 2, "wildtype": "k", "mutant": "r"}],
        )
        fetched = client.get_mutagenesis_job(created["id"])

    assert captured["model_id"] == "esm2_t33_650M_UR50D"
    assert captured["mutations"] == [{"position": 2, "wildtype": "K", "mutant": "R"}]
    assert captured["outputs"] == ["logits", "metrics"]
    assert created["status"] == "queued"
    assert created["adapter_configured"] is False
    assert fetched["id"] == "job-mut-123"


def test_request_embeddings_and_api_error():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/embeddings":
            body = json.loads(request.content.decode())
            assert body["pooling"] == "mean"
            assert body["model_id"] == "esm2_t33_650M_UR50D"
            return httpx.Response(
                202,
                json={"id": "emb-1", "status": "queued", "adapter_configured": False},
            )
        return httpx.Response(422, json={"detail": "Bad request"})

    with _make_client(handler) as client:
        res = client.request_embeddings("MKWVTFISLL")
        assert res["status"] == "queued"
        with pytest.raises(HelixAPIError, match="422"):
            client.get_mutagenesis_job("missing")
