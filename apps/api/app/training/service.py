from __future__ import annotations

import hashlib
import importlib.metadata
import json
import math
import time
from collections import Counter
from typing import Any

import numpy as np
from sqlalchemy import select

from app.db.base import get_session_factory
from app.db.models import AnalysisJob
from app.training.features import (
    featurize_row,
    feature_names,
    normalize_sequence,
    parse_mutation,
)
from app.training.registry import save_model
from app.training.schemas import TrainingConfig, TrainingDataset
from app.training.splits import split_indices
from app.training.trainers import esm_probe_optional, ridge_cpu

MAX_TRAINING_ROWS = 10_000
MAX_DATASET_BYTES = 5_000_000


def trainers_status() -> list[dict[str, Any]]:
    try:
        importlib.metadata.version("numpy")
        ridge = {
            "id": "ridge_cpu",
            "available": True,
            "status": "available",
            "missing_requirements": [],
            "evidence_class": "deterministic_computation",
        }
    except importlib.metadata.PackageNotFoundError:
        ridge = {
            "id": "ridge_cpu",
            "available": False,
            "status": "unavailable",
            "missing_requirements": ["numpy"],
            "evidence_class": "deterministic_computation",
        }
    return [
        ridge,
        esm_probe_optional.availability(),
    ]


def _dataset_kind(rows: list[dict[str, Any]]) -> str | None:
    kinds = set()
    for row in rows:
        has_sequence = bool(row.get("sequence"))
        has_mutation = bool(row.get("wt_seq") and row.get("mutation"))
        if has_sequence == has_mutation:
            return None
        kinds.add("sequence" if has_sequence else "mutation")
    return next(iter(kinds)) if len(kinds) == 1 else None


def validate_dataset(
    dataset: TrainingDataset, task: str = "regression", split_strategy: str = "random"
) -> dict[str, Any]:
    rows = [row.model_dump(exclude_none=True) for row in dataset.rows]
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    digest = hashlib.sha256(canonical).hexdigest()
    issues: list[str] = []
    kind = _dataset_kind(rows)
    if kind is None:
        issues.append("Rows must consistently contain either sequence or both wt_seq and mutation.")
    duplicates = len(rows) - len(
        {json.dumps(row, sort_keys=True, separators=(",", ":"), allow_nan=False) for row in rows}
    )
    if duplicates:
        issues.append(f"Dataset contains {duplicates} duplicate row(s).")
    missing_target = sum(row.get("target") is None for row in rows)
    if missing_target:
        issues.append(f"Dataset contains {missing_target} row(s) with missing targets.")
    if len(rows) > MAX_TRAINING_ROWS:
        issues.append(f"Dataset exceeds the {MAX_TRAINING_ROWS}-row training limit.")
    targets = []
    for index, row in enumerate(rows):
        if kind == "sequence":
            try:
                normalize_sequence(row["sequence"])
                featurize_row(row, kind)
            except ValueError as exc:
                issues.append(f"Row {index + 1}: {exc}")
        elif kind == "mutation":
            try:
                parse_mutation(row["wt_seq"], row["mutation"])
                featurize_row(row, kind)
            except (KeyError, ValueError) as exc:
                issues.append(f"Row {index + 1}: {exc}")
        if row.get("target") is not None:
            try:
                target = float(row["target"])
                if not math.isfinite(target):
                    raise ValueError
                targets.append(target)
            except (TypeError, ValueError):
                issues.append(f"Row {index + 1}: target must be a finite number.")
    class_balance = (
        dict(sorted(Counter(str(int(target)) for target in targets).items()))
        if targets and all(target in (0.0, 1.0) for target in targets)
        else {}
    )
    if task == "classification" and any(target not in (0.0, 1.0) for target in targets):
        issues.append("Binary classification targets must be numeric 0 or 1.")
    if task == "classification" and any(count < 3 for count in class_balance.values()):
        issues.append(
            "Each class requires at least three examples for stratified train/validation/test splits."
        )
    if split_strategy == "group":
        if not any(
            row.get(key)
            for row in rows
            for key in ("uniprot_id", "parent_sequence", "sequence_identity_cluster")
        ):
            issues.append(
                "Group split requires uniprot_id, parent_sequence, or sequence_identity_cluster."
            )
    return {
        "valid": not issues,
        "row_count": len(rows),
        "dataset_sha256": digest,
        "dataset_kind": kind,
        "issues": issues,
        "duplicate_rows": duplicates,
        "class_balance": class_balance,
        "suggested_split": "group split by sequence_identity_cluster"
        if any(row.get("sequence_identity_cluster") for row in rows)
        else "seeded random split",
        "evidence_class": "deterministic_computation",
    }


def _library_versions() -> dict[str, str]:
    versions = {"python": __import__("platform").python_version(), "numpy": np.__version__}
    for package in ("scipy", "torch", "transformers"):
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            versions[package] = "not-installed"
    return versions


def _train(
    rows: list[dict], config: TrainingConfig, dataset_sha256: str
) -> tuple[dict, list, dict]:
    validation = validate_dataset(
        TrainingDataset(name="training dataset", rows=rows),
        task=config.task,
        split_strategy=config.split.strategy,
    )
    if not validation["valid"]:
        raise ValueError("; ".join(validation["issues"]))
    if config.split.strategy == "group" and not config.split.group_column:
        raise ValueError(
            "Set group_column to uniprot_id, parent_sequence, or sequence_identity_cluster."
        )
    if config.split.group_column and any(not row.get(config.split.group_column) for row in rows):
        raise ValueError(f"Every row must supply {config.split.group_column}.")
    kind = validation["dataset_kind"]
    y = np.asarray([float(row["target"]) for row in rows], dtype=np.float64)
    splits = split_indices(rows, y, config.task, config.split)
    if config.trainer_id == "ridge_cpu":
        matrix = np.vstack([featurize_row(row, kind) for row in rows])
        model = ridge_cpu.train(matrix, y, splits, config, list(feature_names(kind)))
    elif config.trainer_id == "esm2_probe":
        model = esm_probe_optional.train(rows, y, splits, config)
    else:
        raise ValueError(f"Unknown trainer: {config.trainer_id}")
    model["dataset_sha256"] = dataset_sha256
    model["dataset_kind"] = kind
    model["split_strategy"] = config.split.strategy
    model["group_column"] = config.split.group_column
    return model, splits, validation


async def execute_training_job(job_id: str) -> None:
    factory = get_session_factory()
    async with factory() as session:
        job = (
            await session.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))
        ).scalar_one_or_none()
        if job is None or job.job_type != "training":
            return
        if job.status in ("completed", "failed", "unavailable"):
            return
        job.status = "running"
        await session.commit()
        payload: dict[str, Any] = {}
        try:
            payload = job.request_payload
            dataset_rows = payload["dataset"]["rows"]
            config = TrainingConfig.model_validate(payload["config"])
            started = time.monotonic()
            model, splits, _ = _train(dataset_rows, config, job.sequence_sha256)
            duration = time.monotonic() - started
            provenance = {
                "dataset_sha256": job.sequence_sha256,
                "dataset_rows": len(dataset_rows),
                "split_strategy": config.split.strategy,
                "seed": config.split.seed,
                "trainer_id": config.trainer_id,
                "dataset_kind": model["dataset_kind"],
                "base_model_id": model.get("base_model_id"),
                "base_model_revision": model.get("base_model_revision"),
                "hyperparameters": config.model_dump(),
                "library_versions": _library_versions(),
                "train_duration_s": duration,
                "evidence_class": "computational_prediction",
                "metrics": model["metrics"],
                "limitations": model["limitations"],
            }
            model_id = job.id
            model["model_id"] = model_id
            model["tenant_id"] = job.tenant_id
            model["provenance"] = provenance
            artifact_uri, artifact_sha256 = save_model(job.tenant_id, model_id, model)
            job.status = "completed"
            job.artifact_uri = artifact_uri
            job.result_payload = {
                "model_id": model_id,
                "trainer_id": config.trainer_id,
                "history": model["history"],
                "metrics": model["metrics"],
                "provenance": provenance,
                "artifact_sha256": artifact_sha256,
                "artifact_uri": artifact_uri,
                "split_rows": {part: len(indices) for part, indices in splits.items()},
                "evidence_class": "computational_prediction",
            }
            job.message = "Training completed using observed dataset rows and an actual CPU/model-runtime fit."
            job.error_message = None
            await session.commit()
        except esm_probe_optional.TrainerUnavailableError as exc:
            message = str(exc)
            job.status = "unavailable"
            job.error_message = message
            job.message = f"Optional trainer unavailable: {message}"
            await session.commit()
        except Exception as exc:
            job.status = "failed"
            job.error_message = f"{type(exc).__name__}: {exc}"
            job.message = "Training failed."
            await session.commit()


def predict_model(model: dict, rows: list[dict]) -> list[dict]:
    kind = model["dataset_kind"]
    if model["trainer_id"] == "esm2_probe":
        from app.training.trainers.esm_probe_optional import embed_sequences

        matrix = embed_sequences([row["sequence"] for row in rows])
    else:
        matrix = np.vstack([featurize_row(row, kind) for row in rows])
    predictions = ridge_cpu.predict(model, matrix)
    lower = np.asarray(model["training_feature_min"], dtype=np.float64)
    upper = np.asarray(model["training_feature_max"], dtype=np.float64)
    results = []
    for row_features, prediction in zip(matrix, predictions, strict=True):
        outside = bool(np.any((row_features < lower) | (row_features > upper)))
        results.append(
            {
                "prediction": float(prediction),
                "out_of_distribution": outside,
                "warnings": [
                    "One or more features are outside training min/max; this is a range warning, not calibrated uncertainty."
                ]
                if outside
                else [],
            }
        )
    return results
