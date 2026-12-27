from __future__ import annotations

import hashlib
import json

import httpx
import numpy as np
import pytest

from app.core.config import settings
from app.db.base import configure_database, init_db
from app.main import app
from app.training.features import featurize_row, feature_names, grantham_distance
from app.training.registry import load_model, save_model
from app.training.schemas import SplitConfig, TrainingConfig, TrainingDataset
from app.training.service import predict_model, validate_dataset
from app.training.splits import split_indices
from app.training.trainers import esm_probe_optional, ridge_cpu


def _synthetic_rows(count: int = 80) -> list[dict]:
    rows = []
    for index in range(count):
        alanines = index % 41 + 5
        valines = index % 9 + 2
        sequence = "A" * alanines + "G" * (60 - alanines - valines) + "V" * valines
        rows.append(
            {
                "sequence": sequence,
                "target": 0.1 * alanines - 0.05 * valines,
            }
        )
    return rows


def test_dataset_validation_rejects_bad_residues_missing_targets_and_duplicates():
    rows = _synthetic_rows(4)
    rows[0]["sequence"] = "ACD*"
    result = validate_dataset(TrainingDataset(rows=rows))
    assert not result["valid"]
    assert any("Invalid IUPAC" in issue for issue in result["issues"])

    rows = _synthetic_rows(4)
    rows[0]["sequence"] = "ACDB"
    result = validate_dataset(TrainingDataset(rows=rows))
    assert not result["valid"]
    assert any("valid IUPAC" in issue for issue in result["issues"])

    rows = _synthetic_rows(4)
    rows[0]["target"] = None
    result = validate_dataset(TrainingDataset(rows=rows))
    assert not result["valid"]
    assert any("missing targets" in issue for issue in result["issues"])

    rows = _synthetic_rows(4)
    rows[1] = rows[0].copy()
    result = validate_dataset(TrainingDataset(rows=rows))
    assert not result["valid"]
    assert result["duplicate_rows"] == 1


def test_group_split_keeps_parent_sequences_disjoint():
    rows = [
        {
            "sequence": f"ACD{'G' * (index % 5)}",
            "target": float(index),
            "parent_sequence": f"parent-{index // 2}",
        }
        for index in range(24)
    ]
    split = split_indices(
        rows,
        np.asarray([row["target"] for row in rows]),
        "regression",
        SplitConfig(strategy="group", group_column="parent_sequence", seed=9),
    )
    group_sets = [
        {rows[index]["parent_sequence"] for index in split[name]}
        for name in ("train", "validation", "test")
    ]
    assert not (group_sets[0] & group_sets[1])
    assert not (group_sets[0] & group_sets[2])
    assert not (group_sets[1] & group_sets[2])


def test_logistic_training_records_real_decreasing_loss_and_classification_metrics():
    rows = _synthetic_rows()
    targets = np.asarray([float(int(row["sequence"].count("A") >= 25)) for row in rows])
    config = TrainingConfig(
        task="classification",
        epochs=100,
        learning_rate=0.1,
        l2=0.01,
        split=SplitConfig(seed=23),
    )
    split = split_indices(rows, targets, config.task, config.split)
    matrix = np.vstack([featurize_row(row, "sequence") for row in rows])
    model = ridge_cpu.train(matrix, targets, split, config, list(feature_names("sequence")))
    assert len(model["history"]) == 100
    assert model["history"][-1]["train_loss"] < model["history"][0]["train_loss"]
    assert {"auroc", "f1", "mcc", "accuracy"} <= set(model["metrics"]["test"])
    assert grantham_distance("A", "W") == 148


def test_ridge_training_persistence_metrics_and_prediction_reproducibility(tmp_path, monkeypatch):
    rows = _synthetic_rows()
    targets = np.asarray([row["target"] for row in rows], dtype=np.float64)
    config = TrainingConfig(split=SplitConfig(seed=13), l2=0.01)
    split = split_indices(rows, targets, config.task, config.split)
    matrix = np.vstack([featurize_row(row, "sequence") for row in rows])
    model = ridge_cpu.train(matrix, targets, split, config, list(feature_names("sequence")))
    model["dataset_kind"] = "sequence"

    train_targets = targets[split["train"]]
    train_constant_loss = np.mean((train_targets - np.mean(train_targets)) ** 2)
    assert model["history"][0]["train_loss"] < train_constant_loss
    assert model["metrics"]["test"]["rmse"] < model["metrics"]["test_baseline"]["rmse"]

    monkeypatch.setattr(settings, "training_artifact_backend", "local")
    monkeypatch.setattr(settings, "training_artifact_dir", str(tmp_path))
    artifact_uri, digest = save_model("test-tenant", "model-test", model)
    artifact_content = (
        tmp_path / hashlib.sha256(b"test-tenant").hexdigest()[:24] / "model-test.json"
    ).read_bytes()
    assert hashlib.sha256(artifact_content).hexdigest() == digest
    assert artifact_uri.startswith("file://")
    restored = load_model("test-tenant", "model-test", expected_sha256=digest)
    predictions_before = predict_model(model, [rows[0]])
    predictions_after = predict_model(restored, [rows[0]])
    assert predictions_before == predictions_after
    artifact_content_path = (
        tmp_path / hashlib.sha256(b"test-tenant").hexdigest()[:24] / "model-test.json"
    )
    artifact_content_path.write_text(artifact_content_path.read_text() + " ", encoding="utf-8")
    with pytest.raises(ValueError, match="SHA-256"):
        load_model("test-tenant", "model-test", expected_sha256=digest)


def test_esm_probe_reports_missing_runtime_without_simulating_training(monkeypatch):
    monkeypatch.setattr(settings, "helix_enable_local_esm", True)
    monkeypatch.setattr(esm_probe_optional.importlib.util, "find_spec", lambda name: None)
    status = esm_probe_optional.availability()
    assert status["status"] == "unavailable"
    assert {"torch", "transformers"} <= set(status["missing_requirements"])


@pytest.mark.asyncio
async def test_training_api_validation_job_models_and_prediction(tmp_path, monkeypatch):
    configure_database(f"sqlite+aiosqlite:///{tmp_path / 'training.db'}")
    await init_db()
    monkeypatch.setattr(settings, "helix_api_key_hashes", None)
    monkeypatch.setattr(settings, "app_env", "test")
    monkeypatch.setattr(settings, "training_artifact_backend", "local")
    monkeypatch.setattr(settings, "training_artifact_dir", str(tmp_path / "artifacts"))
    monkeypatch.setattr(settings, "helix_enable_local_esm", False)

    rows = _synthetic_rows(4)
    invalid_rows = [dict(row, sequence="ACD*") for row in rows]
    missing_rows = [dict(row) for row in rows]
    missing_rows[0]["target"] = None
    duplicate_rows = [rows[0], rows[0], rows[2], rows[3]]

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        trainer_response = await client.get("/api/v1/training/trainers")
        assert trainer_response.status_code == 200
        assert trainer_response.json()["evidence_class"] == "deterministic_computation"
        assert next(item for item in trainer_response.json()["items"] if item["id"] == "ridge_cpu")[
            "available"
        ]

        for file_rows, expected_issue in (
            (invalid_rows, "Invalid IUPAC"),
            (missing_rows, "missing targets"),
            (duplicate_rows, "duplicate"),
        ):
            response = await client.post(
                "/api/v1/training/datasets/validate",
                files={"file": ("dataset.json", json.dumps(file_rows), "application/json")},
            )
            assert response.status_code == 200
            body = response.json()
            assert body["evidence_class"] == "deterministic_computation"
            assert not body["valid"]
            assert any(expected_issue.lower() in issue.lower() for issue in body["issues"])

        validation = await client.post(
            "/api/v1/training/datasets/validate",
            files={"file": ("dataset.json", json.dumps(rows), "application/json")},
        )
        assert validation.status_code == 200 and validation.json()["valid"]
        binary_rows = [
            dict(row, target=float(index % 2)) for index, row in enumerate(_synthetic_rows(6))
        ]
        binary_validation = await client.post(
            "/api/v1/training/datasets/validate",
            files={"file": ("binary.json", json.dumps(binary_rows), "application/json")},
        )
        assert binary_validation.json()["class_balance"] == {"0": 3, "1": 3}

        invalid_job = await client.post(
            "/api/v1/training/jobs",
            json={
                "dataset": {"name": "invalid", "rows": invalid_rows},
                "config": {"trainer_id": "ridge_cpu"},
            },
        )
        assert invalid_job.status_code == 422
        unavailable_esm = await client.post(
            "/api/v1/training/jobs",
            json={
                "dataset": {"name": "esm-unavailable", "rows": _synthetic_rows()},
                "config": {"trainer_id": "esm2_probe"},
            },
        )
        assert unavailable_esm.status_code == 422
        assert "unavailable" in unavailable_esm.json()["detail"].lower()

        create = await client.post(
            "/api/v1/training/jobs",
            json={
                "dataset": {"name": "synthetic API test", "rows": _synthetic_rows()},
                "config": {"trainer_id": "ridge_cpu", "l2": 0.01, "split": {"seed": 13}},
            },
        )
        assert create.status_code == 202, create.text
        job_id = create.json()["id"]
        assert create.json()["status"] == "queued"

        from app.training.service import execute_training_job

        await execute_training_job(job_id)
        job = await client.get(f"/api/v1/training/jobs/{job_id}")
        assert job.status_code == 200
        assert job.json()["status"] == "completed"
        assert job.json()["evidence_class"] == "computational_prediction"
        assert job.json()["history"]
        assert job.json()["artifact_sha256"]
        job_list = await client.get("/api/v1/training/jobs")
        assert any(item["id"] == job_id for item in job_list.json()["items"])

        models = await client.get("/api/v1/training/models")
        assert models.status_code == 200
        assert any(item["id"] == job_id for item in models.json()["items"])
        model_detail = await client.get(f"/api/v1/training/models/{job_id}")
        assert model_detail.status_code == 200
        prediction = await client.post(
            f"/api/v1/training/models/{job_id}/predict",
            json={"items": [{"sequence": _synthetic_rows()[0]["sequence"]}]},
        )
        assert prediction.status_code == 200, prediction.text
        assert prediction.json()["evidence_class"] == "computational_prediction"
        assert len(prediction.json()["predictions"]) == 1
        invalid_prediction = await client.post(
            f"/api/v1/training/models/{job_id}/predict",
            json={"items": [{"sequence": "ACD*"}]},
        )
        assert invalid_prediction.status_code == 422

        foreign_key = "foreign-tenant-key"
        monkeypatch.setattr(
            settings,
            "helix_api_key_hashes",
            f"{hashlib.sha256(foreign_key.encode()).hexdigest()}|read submit|foreign-tenant",
        )
        foreign_read = await client.get(
            f"/api/v1/training/jobs/{job_id}",
            headers={"X-API-Key": foreign_key},
        )
        assert foreign_read.status_code == 404
