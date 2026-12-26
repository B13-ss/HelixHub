import csv
import io
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import ApiIdentity, require_scope
from app.db.base import get_db
from app.db.models import AnalysisJob
from app.schemas.jobs import JobCreateRequest, JobResponse
from app.services.jobs import _serialize_job, create_job

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"])


def _safe_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def build_job_export_csv(job: dict[str, Any]) -> str:
    """Serialize a job dictionary to CSV safely across all job states.

    Handles `result=None`, missing mutation reports, and malformed/partial nested
    payloads without raising AttributeError or TypeError.
    """
    job_id = job.get("id", "")
    status = job.get("status", "")
    task = job.get("task", "")
    model_id = job.get("model_id", "")

    result = _safe_dict(job.get("result"))
    mutation_report = _safe_dict(result.get("mutations"))
    raw_mutations = mutation_report.get("mutations")
    mutations = [m for m in raw_mutations if isinstance(m, dict)] if isinstance(raw_mutations, list) else []

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["job_id", "status", "task", "model_id", "mutation", "delta_log_prob", "experimental_evidence"])
    for item in mutations or [{}]:
        evidence = _safe_dict(item.get("evidence"))
        prediction = _safe_dict(evidence.get("computational_prediction"))
        experimental = _safe_dict(evidence.get("experimental_evidence"))
        writer.writerow([
            job_id,
            status,
            task,
            model_id,
            item.get("label", ""),
            prediction.get("delta_log_prob", ""),
            experimental.get("value", ""),
        ])
    return buffer.getvalue()


@router.post("", response_model=JobResponse, status_code=202)
async def submit_job(
    payload: JobCreateRequest,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    try:
        return await create_job(
            db,
            payload.task,
            payload.sequence,
            payload.model_id,
            mutations=payload.mutations,
            tenant_id=identity.tenant_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/{job_id}", response_model=JobResponse)
async def read_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    row = (await db.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))).scalar_one_or_none()
    if row is None or row.tenant_id != identity.tenant_id:
        raise HTTPException(status_code=404, detail="Job not found")
    return _serialize_job(row)


@router.get("/{job_id}/export")
async def export_job(
    job_id: str,
    format: str = "json",
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
):
    row = (await db.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))).scalar_one_or_none()
    if row is None or row.tenant_id != identity.tenant_id:
        raise HTTPException(status_code=404, detail="Job not found")
    job = _serialize_job(row)
    if format == "json":
        return JSONResponse(content=job)
    if format != "csv":
        raise HTTPException(status_code=400, detail="format must be json or csv")
    csv_text = build_job_export_csv(job)
    return StreamingResponse(
        iter([csv_text]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={job_id}.csv"},
    )
