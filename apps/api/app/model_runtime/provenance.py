"""Standardized scientific provenance builder for every model/engine output."""

from __future__ import annotations

from datetime import datetime, timezone
import importlib.util
from typing import Any, Literal

EvidenceCategory = Literal[
    "deterministic_computation",
    "computational_prediction",
    "experimental_evidence",
]


def _pkg_version(name: str) -> str:
    if importlib.util.find_spec(name) is None:
        return "not_installed"
    try:
        mod = __import__(name)
        return str(getattr(mod, "__version__", "unknown"))
    except Exception:
        return "unreadable"


def build_provenance(
    *,
    model_id: str,
    evidence_category: EvidenceCategory = "computational_prediction",
    model_revision: str = "unpinned",
    device: str = "none",
    execution_ms: float = 0.0,
    seed: int = 42,
    input_sha256: str | None = None,
    limitations: list[str] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Return a consistent, auditable provenance dictionary."""
    payload: dict[str, Any] = {
        "model_id": model_id,
        "model_revision": model_revision or "unpinned",
        "evidence_category": evidence_category,
        "transformers_version": _pkg_version("transformers"),
        "torch_version": _pkg_version("torch"),
        "esm_version": _pkg_version("esm"),
        "device": device,
        "seed": int(seed),
        "execution_ms": round(float(execution_ms), 2),
        "recorded_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    if input_sha256:
        payload["input_sha256"] = input_sha256
    if limitations:
        payload["limitations"] = list(limitations)
    if extra:
        payload.update(extra)
    return payload
