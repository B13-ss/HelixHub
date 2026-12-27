import pytest
from app.adapters.esm2 import Esm2Adapter
from app.biophysics import compute_biophysics, compute_mutation_deltas
from app.db.base import configure_database, get_session_factory, init_db
from app.services.analysis import (
    get_mutagenesis_job,
    lookup_msa_cache,
    queue_mutagenesis_job,
    store_msa_artifact,
)
from app.storage.s3 import S3ArtifactStore, count_alignment_depth
from app.worker.runner import process_analysis_job


class FakeArtifactStore:
    def __init__(self):
        self.objects: dict[str, bytes] = {}

    @staticmethod
    def msa_key(
        bundle: str,
        sha: str,
        fmt: str = "a3m",
        tenant_id: str = "public",
    ) -> str:
        return S3ArtifactStore.msa_key(
            bundle, sha, fmt, tenant_id=tenant_id
        )

    def uri_for(self, key: str) -> str:
        return f"s3://test-bucket/{key}"

    def put_bytes(self, key: str, data: bytes, content_type: str = "text/plain") -> str:
        self.objects[key] = data
        return self.uri_for(key)

    def presign_get(self, key: str, expires_in: int | None = None) -> str:
        return f"https://minio.local/presigned/{key}"


def test_deterministic_biophysics_calculations():
    seq = "MKWVTFISLLFLFSSAYS"
    bio = compute_biophysics(seq)
    assert bio["length"] == 18
    assert bio["molecular_weight_da"] > 2000.0
    assert 3.0 <= bio["isoelectric_point"] <= 12.0
    assert bio["gravy"] > 0.5  # predominantly hydrophobic signal peptide
    assert bio["source"] == "deterministic_biophysics_v1"

    deltas = compute_mutation_deltas(seq, [{"position": 2, "wildtype": "K", "mutant": "D"}])
    assert deltas[0]["label"] == "K2D"
    assert deltas[0]["delta_charge_ph7"] < -1.5
    assert "polarity shift" in deltas[0]["note"]


def test_esm2_adapter_honestly_disabled_by_default():
    adapter = Esm2Adapter(enabled=False)
    out = adapter.embed("MKWVTFISLL")
    assert out["adapter_configured"] is False
    assert out["embedding"] is None


def test_count_alignment_depth_a3m_and_sto():
    assert count_alignment_depth(b">q\nMKW\n>h1\nMKW\n", "a3m") == 2
    assert count_alignment_depth(b"# STOCKHOLM 1.0\ns1 MKW\ns2 MKW\n//\n", "sto") == 2


@pytest.mark.asyncio
async def test_async_sqlalchemy_persistence_and_msa_upload(tmp_path):
    db_file = tmp_path / "test_helix.db"
    configure_database(f"sqlite+aiosqlite:///{db_file}")
    await init_db()
    store = FakeArtifactStore()
    sha = "d26599b51c8b0d3143412590c72f2765d3d211c31a5f21c8ee8c059ea91d01fc"

    async with get_session_factory()() as db:
        miss = await lookup_msa_cache(db, sha, "uniref90_mgnify_pdb", store=store)
        assert miss["cache_hit"] is False

        uploaded = await store_msa_artifact(
            db, sha, "uniref90_mgnify_pdb", "sample.a3m", b">q\nMKWV\n>hit1\nMKWA\n", store=store
        )
        assert uploaded["cache_hit"] is True
        assert uploaded["depth"] == 2
        assert uploaded["presigned_url"].startswith("https://minio.local/presigned/")

        job = await queue_mutagenesis_job(
            db,
            "MKWVTFISLL",
            "esm2_t33_650M_UR50D",
            [{"position": 2, "wildtype": "K", "mutant": "D"}],
            ["logits", "metrics"],
        )
        assert job["status"] == "queued"

    await process_analysis_job(job["id"])

    async with get_session_factory()() as db:
        done = await get_mutagenesis_job(db, job["id"])
        assert done["status"] == "completed"
        assert done["biophysics"]["mutation_deltas"][0]["label"] == "K2D"
        assert done["adapter_configured"] is False


def test_verify_upload_api_key_open_and_protected():
    from fastapi import HTTPException
    from app.api.routes.analysis import verify_upload_api_key

    # Open mode (unset key) allows uploads without header
    verify_upload_api_key(x_api_key=None, expected_key="")
    verify_upload_api_key(x_api_key=None, expected_key=None)

    # Protected mode rejects missing or wrong key with 401
    for bad in (None, "wrong-key"):
        with pytest.raises(HTTPException) as exc:
            verify_upload_api_key(x_api_key=bad, expected_key="super-secret-key")
        assert exc.value.status_code == 401

    # Matching key succeeds
    verify_upload_api_key(x_api_key="super-secret-key", expected_key="super-secret-key")


def test_blosum62_symmetry_and_mutation_score():
    from app.biophysics import BLOSUM62, blosum62_score
    for (a, b), val in BLOSUM62.items():
        assert BLOSUM62[(b, a)] == val
    assert blosum62_score("W", "W") == 11
    assert blosum62_score("K", "D") == -1
