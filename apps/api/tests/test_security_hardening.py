import hashlib

from app.core import auth
from app.storage.s3 import S3ArtifactStore


def test_api_key_hash_config_parses_scopes_and_tenant(monkeypatch):
    raw_key = "test-only-secret-key"
    digest = hashlib.sha256(raw_key.encode()).hexdigest()
    monkeypatch.setattr(auth.settings, "helix_api_key_hashes", f"{digest}|read submit upload|lab-a")

    entries = auth._configured_keys()

    assert entries == [(digest, frozenset({"read", "submit", "upload"}), "lab-a")]
    assert raw_key not in repr(entries)


def test_msa_object_keys_are_tenant_scoped_and_stable():
    key_a = S3ArtifactStore.msa_key("uniref90", "a" * 64, tenant_id="lab-a")
    key_a_again = S3ArtifactStore.msa_key("uniref90", "a" * 64, tenant_id="lab-a")
    key_b = S3ArtifactStore.msa_key("uniref90", "a" * 64, tenant_id="lab-b")

    assert key_a == key_a_again
    assert key_a != key_b
    assert "lab-a" not in key_a
    assert key_a.startswith("tenants/")


def test_authentication_returns_tenant_identity(monkeypatch):
    from starlette.requests import Request

    raw_key = "tenant-specific-key"
    digest = hashlib.sha256(raw_key.encode()).hexdigest()
    monkeypatch.setattr(auth.settings, "helix_api_key_hashes", f"{digest}|read submit|team-7")
    request = Request({
        "type": "http",
        "method": "GET",
        "path": "/api/v1/jobs/example",
        "headers": [(b"x-api-key", raw_key.encode())],
        "query_string": b"",
        "server": ("testserver", 80),
        "client": ("testclient", 123),
        "scheme": "http",
    })

    identity = auth.authenticate(request)

    assert identity is not None
    assert identity.tenant_id == "team-7"
    assert identity.scopes == frozenset({"read", "submit"})
