"""Pydantic schemas for HelixHub DAG scientific workflows (v1.4.1)."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

StepExecutor = Literal["helix_native", "external_cli"]
StepStatus = Literal["planned", "completed", "skipped", "blocked_missing_tools", "failed"]


class WorkflowStep(BaseModel):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]*$")
    name: str = Field(min_length=1, max_length=128)
    executor: StepExecutor = "helix_native"
    handler: str = Field(
        min_length=1,
        max_length=128,
        description="Native HelixHub handler name or external CLI tool name.",
    )
    depends_on: list[str] = Field(default_factory=list)
    required_tools: list[str] = Field(
        default_factory=list,
        description="External binaries required on PATH for this step.",
    )
    optional: bool = False
    params: dict[str, Any] = Field(default_factory=dict)
    description: str = ""


class WorkflowSpec(BaseModel):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]*$")
    name: str = Field(min_length=1, max_length=128)
    version: str = "1.0.0"
    domain: str = "protein"
    description: str = ""
    steps: list[WorkflowStep] = Field(min_length=1, max_length=64)


class StepExecutionRecord(BaseModel):
    step_id: str
    name: str
    executor: StepExecutor
    optional: bool = False
    status: StepStatus
    wave: int
    upstream_step_ids: list[str] = Field(default_factory=list)
    missing_tools: list[str] = Field(default_factory=list)
    skip_reason: str | None = None
    output: dict[str, Any] | None = None
    error: str | None = None
    duration_ms: float = 0.0


class WorkflowRunResult(BaseModel):
    workflow_id: str
    workflow_version: str
    status: Literal["planned", "completed", "partial", "blocked_missing_tools", "failed"]
    executed_at_utc: str
    waves: list[list[str]]
    steps: list[StepExecutionRecord]
    missing_tools: list[str] = Field(default_factory=list)
    provenance: dict[str, Any] = Field(default_factory=dict)
