from typing import Any, Literal
from pydantic import BaseModel, Field


class JobCreateRequest(BaseModel):
    task: Literal[
        "protein_embedding",
        "structure_prediction",
        "token_probabilities",
        "in_silico_mutagenesis",
    ]
    sequence: str = Field(min_length=1, max_length=100_000)
    model_id: str = Field(min_length=2, max_length=100)
    mutations: list[dict[str, Any]] = Field(default_factory=list)


class JobResponse(BaseModel):
    id: str
    status: Literal["queued", "running", "completed", "succeeded", "failed"]
    task: str
    model_id: str
    sequence_sha256: str
    adapter_configured: bool
    message: str
    biophysics: dict[str, Any] | None = None
    result: dict[str, Any] | None = None
    provenance: dict[str, Any] | None = None
    artifact_uri: str | None = None
    error_message: str | None = None
