from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.storage.s3 import artifact_store


def _tenant_namespace(tenant_id: str) -> str:
    return hashlib.sha256(tenant_id.encode("utf-8")).hexdigest()[:24]


def _artifact_key(tenant_id: str, model_id: str) -> str:
    return f"tenants/{_tenant_namespace(tenant_id)}/training/{model_id}.json"


class ArtifactIntegrityError(ValueError):
    """Raised when persisted model bytes do not match their recorded digest."""


def save_model(tenant_id: str, model_id: str, model: dict[str, Any]) -> tuple[str, str]:
    content = json.dumps(model, sort_keys=True, separators=(",", ":"), allow_nan=False).encode(
        "utf-8"
    )
    digest = hashlib.sha256(content).hexdigest()
    if settings.training_artifact_backend == "s3":
        key = _artifact_key(tenant_id, model_id)
        uri = artifact_store.put_bytes(key, content, content_type="application/json")
        return uri, digest
    if settings.training_artifact_backend != "local":
        raise ValueError("TRAINING_ARTIFACT_BACKEND must be 'local' or 's3'.")
    root = Path(settings.training_artifact_dir).expanduser().resolve()
    destination = (root / _tenant_namespace(tenant_id) / f"{model_id}.json").resolve()
    if root not in destination.parents:
        raise ValueError("Training artifact path escapes the configured artifact directory.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".json.tmp")
    temporary.write_bytes(content)
    os.replace(temporary, destination)
    return destination.as_uri(), digest


def load_model(
    tenant_id: str,
    model_id: str,
    expected_sha256: str | None = None,
) -> dict[str, Any]:
    if settings.training_artifact_backend == "s3":
        key = _artifact_key(tenant_id, model_id)
        response = artifact_store._get_client().get_object(Bucket=artifact_store.bucket, Key=key)
        body = response["Body"]
        try:
            content = body.read()
        finally:
            body.close()
    else:
        if settings.training_artifact_backend != "local":
            raise ValueError("TRAINING_ARTIFACT_BACKEND must be 'local' or 's3'.")
        root = Path(settings.training_artifact_dir).expanduser().resolve()
        path = (root / _tenant_namespace(tenant_id) / f"{model_id}.json").resolve()
        if root not in path.parents:
            raise ValueError("Training artifact path escapes the configured artifact directory.")
        content = path.read_bytes()
    if expected_sha256 and hashlib.sha256(content).hexdigest() != expected_sha256:
        raise ArtifactIntegrityError("Model artifact SHA-256 does not match the recorded digest.")
    return json.loads(content)
