"""Runtime interfaces and capability descriptors for model adapters."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

ModelCapability = Literal[
    "protein_embedding",
    "token_probabilities",
    "in_silico_mutagenesis",
    "structure_prediction",
    "sequence_design",
]


@dataclass(frozen=True)
class RuntimeModelSpec:
    model_id: str
    name: str
    family: str
    primary_task: str
    provider: str
    hf_repo_id: str
    revision_hash: str
    parameter_count: str
    license: str
    supported_tasks: tuple[str, ...]
    hardware_requirements: str
    description: str
    license_review_required: bool = True
    requires_gpu: bool = False
    max_sequence_length: int | None = None
    adapter_key: str | None = None
    calibration_note: str = (
        "Likelihoods from 35M-650M models are generally better calibrated for "
        "zero-shot scoring than ultra-large (>3B) models."
    )
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def revision_pinned(self) -> bool:
        rev = self.revision_hash.strip()
        return len(rev) == 40 and all(ch in "0123456789abcdefABCDEF" for ch in rev)


class RuntimeModelAdapter(Protocol):
    model_id: str

    @property
    def dependencies_available(self) -> bool: ...

    @property
    def weights_loaded(self) -> bool: ...

    @property
    def is_configured(self) -> bool: ...
