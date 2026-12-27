"""Unified Model Registry with honest adapter status resolution."""

from __future__ import annotations

from typing import Any, Callable

from .interfaces import RuntimeModelAdapter, RuntimeModelSpec


class ModelRegistry:
    """Registry mapping model IDs to capability specs and optional live adapters."""

    def __init__(self) -> None:
        self._specs: dict[str, RuntimeModelSpec] = {}
        self._adapter_resolvers: dict[str, Callable[[], RuntimeModelAdapter]] = {}

    def register_spec(self, spec: RuntimeModelSpec) -> None:
        self._specs[spec.model_id] = spec

    def register_adapter(
        self, adapter_key: str, resolver: Callable[[], RuntimeModelAdapter]
    ) -> None:
        self._adapter_resolvers[adapter_key] = resolver

    def get_spec(self, model_id: str) -> RuntimeModelSpec | None:
        return self._specs.get(model_id)

    def resolve_runtime_status(self, spec: RuntimeModelSpec) -> str:
        """Never report configured_unverified/ready when no adapter exists for a model."""
        if not spec.adapter_key or spec.adapter_key not in self._adapter_resolvers:
            return "weights_not_mounted"
        try:
            adapter = self._adapter_resolvers[spec.adapter_key]()
        except Exception:
            return "weights_not_mounted"
        if getattr(adapter, "weights_loaded", False):
            return "ready"
        return "configured_unverified" if getattr(adapter, "is_configured", False) else "weights_not_mounted"

    def serialize(self, spec: RuntimeModelSpec) -> dict[str, Any]:
        return {
            "model_id": spec.model_id,
            "id": spec.model_id,
            "name": spec.name,
            "family": spec.family,
            "task": spec.primary_task,
            "provider": spec.provider,
            "hf_repo_id": spec.hf_repo_id,
            "revision_hash": spec.revision_hash,
            "revision_pinned": spec.revision_pinned,
            "parameter_count": spec.parameter_count,
            "license": spec.license,
            "supported_tasks": list(spec.supported_tasks),
            "runtime_status": self.resolve_runtime_status(spec),
            "hardware_requirements": spec.hardware_requirements,
            "requires_gpu": spec.requires_gpu,
            "max_sequence_length": spec.max_sequence_length,
            "status": "catalog_only",
            "description": spec.description,
            "calibration_note": spec.calibration_note,
            "license_review_required": spec.license_review_required,
        }

    def list_models(self, *, task: str | None = None) -> list[dict[str, Any]]:
        specs = self._specs.values()
        if task:
            specs = [s for s in specs if task in s.supported_tasks]
        return [self.serialize(s) for s in specs]

    def find_model(self, model_id: str) -> dict[str, Any] | None:
        spec = self._specs.get(model_id)
        return self.serialize(spec) if spec is not None else None


default_registry = ModelRegistry()
