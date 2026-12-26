import csv
import io
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.db.base import get_db
from app.schemas.jobs import JobCreateRequest, JobResponse
from app.services.jobs import create_job, get_job
from app.core.auth import ApiIdentity, require_scope
from app.db.models import AnalysisJob

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"])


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
    job = None if row is None or row.tenant_id != identity.tenant_id else await get_job(db, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.get("/{job_id}/export")
async def export_job(job_id: str, format: str = "json", db: AsyncSession = Depends(get_db), identity: ApiIdentity = Depends(require_scope("read"))):
    row = (await db.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))).scalar_one_or_none()
    if row is None or row.tenant_id != identity.tenant_id:
        raise HTTPException(status_code=404, detail="Job not found")
    job = await get_job(db, job_id)
    if format == "json":
        return JSONResponse(content=job)
    if format != "csv":
        raise HTTPException(status_code=400, detail="format must be json or csv")
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["job_id", "status", "task", "model_id", "mutation", "delta_log_prob", "experimental_evidence"])
    mutation_report = (job or {}).get("result", {}).get("mutations") or {}
    mutations = mutation_report.get("mutations", []) if isinstance(mutation_report, dict) else []
    for item in mutations or [{}]:
        evidence = item.get("evidence", {})
        prediction = evidence.get("computational_prediction") or {}
        experimental = evidence.get("experimental_evidence") or {}
        writer.writerow([job_id, row.status, row.job_type, row.model_id, item.get("label", ""), prediction.get("delta_log_prob", ""), experimental.get("value", "")])
    return StreamingResponse(iter([buffer.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={job_id}.csv"})
