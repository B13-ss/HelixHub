from typing import Literal
from pydantic import BaseModel, Field, field_validator


JobStatus = Literal["queued", "running", "completed", "succeeded", "failed"]


class ProvenanceBlock(BaseModel):
    model_id: str
    model_revision: str = "unpinned"
    transformers_version: str = "not_installed"
    torch_version: str = "not_installed"
    device: str = "none"
    seed: int = 42
    execution_ms: float = 0.0


class MutationDelta(BaseModel):
    position: int
    wildtype: str
    mutant: str
    label: str
    delta_mw_da: float
    delta_hydropathy: float
    delta_charge_ph7: float
    polarity_change: str
    volume_class_change: str
    blosum62_score: int | None = None
    note: str


class MutationScore(BaseModel):
    position: int
    wildtype: str
    mutant: str
    label: str
    wt_log_prob: float
    mt_log_prob: float
    delta_log_prob: float
    fitness_class: Literal["deleterious", "neutral", "beneficial"]


class BiophysicsProfile(BaseModel):
    length: int
    standard_residue_count: int
    molecular_weight_da: float
    isoelectric_point: float
    net_charge_ph7: float
    gravy: float
    aromaticity: float
    helix_fraction: float
    sheet_fraction: float
    turn_fraction: float
    source: str = "deterministic_biophysics_v1"
    mutation_deltas: list[MutationDelta] | None = None


class EmbeddingJobRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=100_000)
    model_id: str = Field(default="esm2-t6-8m", min_length=2, max_length=100)
    layers: list[int] = Field(default_factory=lambda: [-1], min_length=1, max_length=8)
    pooling: Literal["mean", "cls", "per_residue"] = "mean"
    include_projection: bool = Field(
        default=True,
        description="Request deterministic 2D PCA coordinates for residue visualization.",
    )


class EmbeddingProjectionPoint(BaseModel):
    label: str
    x: float
    y: float
    group: str | None = None


class EmbeddingJobResponse(BaseModel):
    id: str
    status: JobStatus
    model_id: str
    sequence_sha256: str
    length: int
    layers: list[int]
    pooling: Literal["mean", "cls", "per_residue"]
    include_projection: bool
    artifact_uri: str | None = None
    shape: list[int] | None = None
    projection: list[EmbeddingProjectionPoint] | None = None
    biophysics: BiophysicsProfile | None = None
    provenance: ProvenanceBlock | None = None
    adapter_configured: bool = False
    message: str


class TokenProbabilityRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=4096)
    model_id: str = Field(default="esm2-t6-8m", min_length=2, max_length=100)
    temperature: float = Field(default=1.0, gt=0.0, le=5.0)


class TokenProbabilityHeatmapResponse(BaseModel):
    id: str
    status: JobStatus
    model_id: str
    sequence_sha256: str
    length: int
    alphabet: list[str]
    positions: list[int] | None = None
    matrix: list[list[float]] | None = None
    artifact_uri: str | None = None
    biophysics: BiophysicsProfile | None = None
    provenance: ProvenanceBlock | None = None
    adapter_configured: bool = False
    message: str


class MsaCacheLookupResponse(BaseModel):
    sequence_sha256: str
    database_bundle: str
    cache_hit: bool
    format: Literal["a3m", "sto", "fasta"] | None = None
    depth: int | None = None
    size_bytes: int | None = None
    artifact_uri: str | None = None
    presigned_url: str | None = None
    created_at: str | None = None
    message: str


class PointMutation(BaseModel):
    position: int = Field(ge=1, description="1-indexed residue position.")
    wildtype: str = Field(min_length=1, max_length=1)
    mutant: str = Field(min_length=1, max_length=1)

    @field_validator("wildtype", "mutant")
    @classmethod
    def uppercase_residue(cls, value: str) -> str:
        return value.strip().upper()


class MutagenesisJobRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=4096)
    model_id: str = Field(default="esm2-t6-8m", min_length=2, max_length=100)
    mutations: list[PointMutation] = Field(min_length=1, max_length=256)
    outputs: list[Literal["logits", "metrics", "embedding"]] = Field(
        default_factory=lambda: ["logits", "metrics", "embedding"],
        min_length=1,
    )


class MutagenesisJobResponse(BaseModel):
    id: str
    status: JobStatus
    model_id: str
    sequence_sha256: str
    length: int
    mutations: list[PointMutation]
    outputs: list[Literal["logits", "metrics", "embedding"]]
    mutation_scores: list[MutationScore] | None = None
    artifact_uri: str | None = None
    biophysics: BiophysicsProfile | None = None
    provenance: ProvenanceBlock | None = None
    adapter_configured: bool = False
    message: str
