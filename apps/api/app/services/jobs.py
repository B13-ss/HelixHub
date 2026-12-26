"""Database-backed job service unified on AnalysisJob.

All jobs created via POST /api/v1/jobs are persisted in PostgreSQL (or SQLite
in tests) with status='queued' so the standalone worker (`python -m app.worker.loop`)
claims and processes the exact same rows.
"""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AnalysisJob
from .catalog import find_model
from .proteins import validate_protein_sequence


def _serialize_job(job: AnalysisJob) -> dict[str, Any]:
    return {
        "id": job.id,
        "tenant_id": job.tenant_id,
        "status": job.status,
        "task": job.job_type,
        "model_id": job.model_id,
        "sequence_sha256": job.sequence_sha256,
        "adapter_configured": bool(job.adapter_configured),
        "message": job.message or "",
        "biophysics": job.biophysics_payload,
        "result": job.result_payload,
        "provenance": job.provenance_payload,
        "artifact_uri": job.artifact_uri,
        "error_message": job.error_message,
    }


async def create_job(
    db: AsyncSession,
    task: str,
    sequence: str,
    model_id: str,
    mutations: list[dict[str, Any]] | None = None,
    tenant_id: str = "public",
) -> dict[str, Any]:
    model = find_model(model_id)
    if model is None:
        raise ValueError(f"Unknown model_id: {model_id}")
    validation = validate_protein_sequence(sequence)
    if not validation["valid"]:
        raise ValueError("Invalid protein sequence: " + validation["message"])
    if model["task"] != task:
        raise ValueError(f"Model {model_id} does not support task {task}")

    clean_seq = validation["normalized_sequence"]
    job = AnalysisJob(
        id=str(uuid4()),
        tenant_id=tenant_id,
        job_type=task,
        status="queued",
        model_id=model_id,
        sequence_sha256=validation["sha256"],
        sequence_length=len(clean_seq),
        request_payload={
            "sequence": clean_seq,
            "mutations": mutations or [],
        },
        adapter_configured=False,
        message="Job queued in database for standalone worker execution.",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job)


async def get_job(db: AsyncSession, job_id: str) -> dict[str, Any] | None:
    result = await db.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))
    job = result.scalar_one_or_none()
    if job is None:
        return None
    return _serialize_job(job)
