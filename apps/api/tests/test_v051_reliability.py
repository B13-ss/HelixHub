"""Tests for HelixHub v0.5.1 reliability release: DB-backed jobs & worker recovery."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
import pytest

from app.db.base import configure_database, get_session_factory, init_db
from app.db.models import AnalysisJob
from app.services.jobs import create_job, get_job
from app.worker.loop import claim_next_queued_job, recover_stale_running_jobs
from app.worker.runner import process_analysis_job


def test_jobs_service_has_no_in_memory_dict():
    src = (Path(__file__).resolve().parents[1] / "app/services/jobs.py").read_text(encoding="utf-8")
    assert "_JOBS" not in src


def test_docker_compose_yaml_valid_and_has_fixed_healthcheck():
    yaml = pytest.importorskip("yaml")
    compose = Path(__file__).resolve().parents[3] / "docker-compose.yml"
    data = yaml.safe_load(compose.read_text(encoding="utf-8"))
    assert "api" in data["services"]
    assert "worker" in data["services"]
    hc_test = data["services"]["api"]["healthcheck"]["test"]
    assert isinstance(hc_test, list) and hc_test[0] == "CMD"


def test_esm2_adapter_does_not_fallback_to_main():
    src = (Path(__file__).resolve().parents[1] / "app/adapters/esm2.py").read_text(encoding="utf-8")
    assert 'or "main"' not in src


@pytest.mark.asyncio
async def test_db_backed_job_end_to_end_with_worker(tmp_path):
    db_file = tmp_path / "v051_jobs.db"
    configure_database(f"sqlite+aiosqlite:///{db_file}")
    await init_db()

    async with get_session_factory()() as db:
        created = await create_job(
            db,
            task="protein_embedding",
            sequence="MKWVTFISLLFLFSSAYS",
            model_id="esm2_t33_650M_UR50D",
        )
        assert created["status"] == "queued"

    claimed_id = await claim_next_queued_job()
    assert claimed_id == created["id"]

    await process_analysis_job(claimed_id)

    async with get_session_factory()() as db:
        done = await get_job(db, created["id"])
        assert done is not None
        assert done["status"] == "completed"
        assert done["biophysics"] is not None
        assert done["provenance"] is not None


@pytest.mark.asyncio
async def test_recover_stale_running_jobs_only_requeues_expired(tmp_path):
    db_file = tmp_path / "v051_recovery.db"
    configure_database(f"sqlite+aiosqlite:///{db_file}")
    await init_db()

    now = datetime.now(timezone.utc)
    async with get_session_factory()() as db:
        db.add(AnalysisJob(
            id="stale-job",
            job_type="protein_embedding",
            status="running",
            model_id="esm2_t33_650M_UR50D",
            sequence_sha256="a" * 64,
            sequence_length=4,
            request_payload={"sequence": "MKWV"},
            updated_at=now - timedelta(seconds=600),
        ))
        db.add(AnalysisJob(
            id="fresh-job",
            job_type="protein_embedding",
            status="running",
            model_id="esm2_t33_650M_UR50D",
            sequence_sha256="b" * 64,
            sequence_length=4,
            request_payload={"sequence": "MKWV"},
            updated_at=now - timedelta(seconds=10),
        ))
        await db.commit()

    recovered = await recover_stale_running_jobs(stale_after_seconds=300.0)
    assert recovered == 1

    async with get_session_factory()() as db:
        stale = await get_job(db, "stale-job")
        fresh = await get_job(db, "fresh-job")
        assert stale is not None and stale["status"] == "queued"
        assert fresh is not None and fresh["status"] == "running"
