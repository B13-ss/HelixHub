from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

EvidenceClass = Literal[
    "deterministic_computation", "computational_prediction", "experimental_evidence"
]


class DatasetRow(BaseModel):
    model_config = ConfigDict(extra="allow")

    sequence: str | None = Field(default=None, min_length=1, max_length=4096)
    wt_seq: str | None = Field(default=None, min_length=1, max_length=4096)
    mutation: str | None = Field(default=None, min_length=3, max_length=16)
    target: float | None = Field(default=None, allow_inf_nan=False)
    uniprot_id: str | None = Field(default=None, max_length=128)
    parent_sequence: str | None = Field(default=None, max_length=4096)
    sequence_identity_cluster: str | None = Field(default=None, max_length=128)


class TrainingDataset(BaseModel):
    name: str = Field(default="uploaded dataset", min_length=1, max_length=128)
    rows: list[DatasetRow] = Field(min_length=4, max_length=20_000)


class DatasetValidationResult(BaseModel):
    valid: bool
    row_count: int
    dataset_sha256: str
    dataset_kind: Literal["sequence", "mutation"] | None = None
    issues: list[str] = Field(default_factory=list)
    duplicate_rows: int = 0
    class_balance: dict[str, int] = Field(default_factory=dict)
    suggested_split: str
    evidence_class: Literal["deterministic_computation"] = "deterministic_computation"


class SplitConfig(BaseModel):
    strategy: Literal["random", "group"] = "random"
    seed: int = Field(default=17, ge=0, le=2**32 - 1)
    test_fraction: float = Field(default=0.2, gt=0.05, lt=0.5)
    validation_fraction: float = Field(default=0.15, gt=0.05, lt=0.4)
    group_column: Literal["uniprot_id", "parent_sequence", "sequence_identity_cluster"] | None = (
        None
    )
    regression_bins: int = Field(default=5, ge=2, le=20)

    @model_validator(mode="after")
    def require_training_partition(self) -> "SplitConfig":
        if self.test_fraction + self.validation_fraction >= 0.9:
            raise ValueError("Test and validation fractions must leave at least 10% for training.")
        return self


class TrainingConfig(BaseModel):
    task: Literal["regression", "classification"] = "regression"
    trainer_id: Literal["ridge_cpu", "esm2_probe"] = "ridge_cpu"
    split: SplitConfig = Field(default_factory=SplitConfig)
    l2: float = Field(default=1.0, ge=0.0, le=1_000_000.0)
    epochs: int = Field(default=100, ge=1, le=2_000)
    learning_rate: float = Field(default=0.05, gt=0.0, le=1.0)


class TrainingJobRequest(BaseModel):
    dataset: TrainingDataset
    config: TrainingConfig = Field(default_factory=TrainingConfig)


class EpochMetric(BaseModel):
    epoch: int = Field(ge=1)
    train_loss: float
    validation_loss: float


class ArtifactProvenance(BaseModel):
    dataset_sha256: str
    dataset_rows: int = Field(ge=1)
    split_strategy: str
    seed: int
    trainer_id: str
    dataset_kind: Literal["sequence", "mutation"] | None = None
    base_model_id: str | None = None
    base_model_revision: str | None = None
    hyperparameters: dict[str, Any]
    library_versions: dict[str, str]
    train_duration_s: float = Field(ge=0)
    evidence_class: Literal["computational_prediction"] = "computational_prediction"
    metrics: dict[str, Any]
    limitations: list[str]


class PredictionRequest(BaseModel):
    items: list[DatasetRow] = Field(min_length=1, max_length=1000)


class PredictionItem(BaseModel):
    prediction: float
    out_of_distribution: bool
    warnings: list[str]


class PredictionResponse(BaseModel):
    model_id: str
    predictions: list[PredictionItem]
    evidence_class: Literal["computational_prediction"] = "computational_prediction"
