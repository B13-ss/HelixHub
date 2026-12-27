from __future__ import annotations

import csv
import hashlib
import io
import json
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import ApiIdentity, require_scope
from app.db.base import get_db
from app.db.models import AnalysisJob
from app.training.registry import ArtifactIntegrityError, load_model
from app.training.schemas import (
    DatasetValidationResult,
    PredictionRequest,
    PredictionResponse,
    TrainingDataset,
    TrainingJobRequest,
)
from app.training.trainers.esm_probe_optional import TrainerUnavailableError
from app.training.service import (
    MAX_DATASET_BYTES,
    MAX_TRAINING_ROWS,
    predict_model,
    trainers_status,
    validate_dataset,
)

router = APIRouter(prefix="/api/v1/training", tags=["training"])


def _serialize_job(job: AnalysisJob) -> dict[str, Any]:
    result = job.result_payload or {}
    return {
        "id": job.id,
        "status": job.status,
        "trainer_id": job.model_id,
        "message": job.message,
        "error_message": job.error_message,
        "history": result.get("history", []),
        "metrics": result.get("metrics"),
        "provenance": result.get("provenance"),
        "artifact_sha256": result.get("artifact_sha256"),
        "artifact_uri": job.artifact_uri,
        "evidence_class": result.get("evidence_class", "computational_prediction"),
        "created_at": job.created_at.isoformat() if job.created_at else None,
    }


async def _owned_training_job(db: AsyncSession, job_id: str, tenant_id: str) -> AnalysisJob:
    job = (
        await db.execute(
            select(AnalysisJob).where(
                AnalysisJob.id == job_id,
                AnalysisJob.job_type == "training",
                AnalysisJob.tenant_id == tenant_id,
            )
        )
    ).scalar_one_or_none()
    if job is None:
        raise HTTPException(status_code=404, detail="Training job or model not found.")
    return job


@router.get("/trainers")
async def get_trainers(_: ApiIdentity = Depends(require_scope("read"))) -> dict:
    return {"items": trainers_status(), "evidence_class": "deterministic_computation"}


@router.post("/datasets/validate", response_model=DatasetValidationResult)
async def validate_uploaded_dataset(
    file: UploadFile = File(...),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    del identity
    content = await file.read(MAX_DATASET_BYTES + 1)
    if len(content) > MAX_DATASET_BYTES:
        raise HTTPException(
            status_code=413, detail=f"Dataset upload exceeds {MAX_DATASET_BYTES} bytes."
        )
    try:
        text = content.decode("utf-8-sig")
        filename = (file.filename or "").lower()
        if filename.endswith(".csv"):
            rows = list(csv.DictReader(io.StringIO(text)))
        elif filename.endswith(".json"):
            parsed = json.loads(text)
            rows = (
                parsed
                if isinstance(parsed, list)
                else parsed.get("rows")
                if isinstance(parsed, dict)
                else None
            )
            if not isinstance(rows, list):
                raise ValueError(
                    "JSON dataset must be an array of row objects or an object with a rows array."
                )
        else:
            raise ValueError("Upload a .csv or .json file.")
        if len(rows) > MAX_TRAINING_ROWS:
            raise ValueError(f"Dataset exceeds the {MAX_TRAINING_ROWS}-row training limit.")
        dataset = TrainingDataset(name=file.filename or "uploaded dataset", rows=rows)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_url=False)) from exc
    except (UnicodeDecodeError, json.JSONDecodeError, csv.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid dataset file: {exc}") from exc
    return validate_dataset(dataset)


@router.post("/jobs", status_code=202)
async def create_training_job(
    payload: TrainingJobRequest,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    validation = validate_dataset(
        payload.dataset,
        task=payload.config.task,
        split_strategy=payload.config.split.strategy,
    )
    if not validation["valid"]:
        raise HTTPException(status_code=422, detail={"issues": validation["issues"]})
    if payload.config.trainer_id == "esm2_probe" and validation["dataset_kind"] != "sequence":
        raise HTTPException(
            status_code=422, detail="The ESM-2 probe currently supports sequence datasets only."
        )
    if payload.config.split.strategy == "group":
        if not payload.config.split.group_column:
            raise HTTPException(status_code=422, detail="group_column is required for group split.")
        groups = [
            getattr(row, payload.config.split.group_column, None) for row in payload.dataset.rows
        ]
        if any(not group for group in groups):
            raise HTTPException(
                status_code=422, detail="Every row must provide the selected group column."
            )
        if len(set(groups)) < 3:
            raise HTTPException(
                status_code=422, detail="Group split requires at least three distinct groups."
            )
    trainer = next(
        (item for item in trainers_status() if item["id"] == payload.config.trainer_id), None
    )
    if trainer is None or not trainer["available"]:
        reason = ", ".join(trainer["missing_requirements"]) if trainer else "unknown trainer"
        raise HTTPException(status_code=422, detail=f"Requested trainer is unavailable: {reason}")
    rows = [row.model_dump(exclude_none=True) for row in payload.dataset.rows]
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    digest = hashlib.sha256(canonical).hexdigest()
    job = AnalysisJob(
        id=str(uuid4()),
        tenant_id=identity.tenant_id,
        job_type="training",
        status="queued",
        model_id=payload.config.trainer_id,
        sequence_sha256=digest,
        sequence_length=len(rows),
        request_payload={
            "dataset": {"name": payload.dataset.name, "rows": rows},
            "config": payload.config.model_dump(),
        },
        message="Training job queued for the database-backed worker.",
        max_retries=1,
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job)


@router.get("/jobs")
async def list_training_jobs(
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    result = await db.execute(
        select(AnalysisJob)
        .where(AnalysisJob.job_type == "training", AnalysisJob.tenant_id == identity.tenant_id)
        .order_by(AnalysisJob.created_at.desc())
        .limit(100)
    )
    items = [_serialize_job(job) for job in result.scalars().all()]
    return {"items": items}


@router.get("/jobs/{job_id}")
async def read_training_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    job = await _owned_training_job(db, job_id, identity.tenant_id)
    return _serialize_job(job)


@router.get("/models")
async def list_trained_models(
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    result = await db.execute(
        select(AnalysisJob)
        .where(
            AnalysisJob.job_type == "training",
            AnalysisJob.status == "completed",
            AnalysisJob.tenant_id == identity.tenant_id,
        )
        .order_by(AnalysisJob.created_at.desc())
        .limit(100)
    )
    return {"items": [_serialize_job(job) for job in result.scalars().all()]}


@router.get("/models/{model_id}")
async def read_trained_model(
    model_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    job = await _owned_training_job(db, model_id, identity.tenant_id)
    if job.status != "completed":
        raise HTTPException(status_code=409, detail="Model is not completed.")
    return _serialize_job(job)


@router.post("/models/{model_id}/predict", response_model=PredictionResponse)
async def predict_with_model(
    model_id: str,
    payload: PredictionRequest,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    job = await _owned_training_job(db, model_id, identity.tenant_id)
    if job.status != "completed":
        raise HTTPException(status_code=409, detail="Model is not completed.")
    try:
        artifact_sha256 = (job.result_payload or {}).get("artifact_sha256")
        if not artifact_sha256:
            raise FileNotFoundError("Model artifact checksum is missing.")
        model = load_model(identity.tenant_id, model_id, expected_sha256=artifact_sha256)
        rows = [row.model_dump(exclude_none=True) for row in payload.items]
        result = predict_model(model, rows)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=410, detail="Model artifact is unavailable.") from exc
    except ArtifactIntegrityError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except TrainerUnavailableError as exc:
        raise HTTPException(
            status_code=503, detail=f"Optional ESM-2 runtime unavailable: {exc}"
        ) from exc
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "model_id": model_id,
        "predictions": result,
        "evidence_class": "computational_prediction",
    }
