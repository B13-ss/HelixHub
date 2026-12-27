"""Platform runtime, workflow engine, and pangenome domain routes (v1.4.0)."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import require_scope
from app.domains.pangenome import analyze_pangenome_tsv
from app.domains.tools import probe_installed_tools
from app.model_runtime import detect_hardware
from app.workflows import (
    WorkflowSpec,
    WorkflowValidationError,
    execute_workflow,
    get_workflow_template,
    list_workflow_templates,
    plan_workflow,
)

router = APIRouter(prefix="/api/v1", tags=["platform"])


class WorkflowRunRequest(BaseModel):
    template_id: str | None = Field(default=None, max_length=64)
    workflow: WorkflowSpec | None = None
    inputs: dict[str, Any] = Field(default_factory=dict)
    dry_run: bool = False


class PangenomeAnalyzeRequest(BaseModel):
    tsv_text: str = Field(min_length=10, max_length=10_000_000)
    gff_text: str | None = Field(default=None, max_length=10_000_000)
    core_threshold: float = Field(default=0.95, gt=0.0, le=1.0)
    max_blocks_returned: int = Field(default=500, ge=1, le=5000)


@router.get("/runtime/hardware")
def get_runtime_hardware() -> dict[str, Any]:
    """Return live host CPU/GPU hardware detection."""
    return detect_hardware().to_dict()


@router.get("/runtime/tools")
def get_runtime_tools() -> dict[str, Any]:
    """Report which external bioinformatics CLI binaries are actually installed on PATH."""
    return probe_installed_tools()


@router.get("/workflows/templates")
def get_templates() -> dict[str, Any]:
    templates = [t.model_dump() for t in list_workflow_templates()]
    return {"count": len(templates), "items": templates}


@router.post("/workflows/validate")
def validate_workflow_endpoint(
    spec: WorkflowSpec, _identity=Depends(require_scope("read"))
) -> dict[str, Any]:
    try:
        plan = plan_workflow(spec)
        return plan.model_dump()
    except WorkflowValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/workflows/run")
def run_workflow_endpoint(
    payload: WorkflowRunRequest, _identity=Depends(require_scope("submit"))
) -> dict[str, Any]:
    if payload.workflow is not None:
        spec = payload.workflow
    elif payload.template_id:
        tpl = get_workflow_template(payload.template_id)
        if tpl is None:
            raise HTTPException(
                status_code=404, detail=f"Unknown workflow template: {payload.template_id}"
            )
        spec = tpl
    else:
        raise HTTPException(
            status_code=422, detail="Provide either 'template_id' or inline 'workflow' spec."
        )

    try:
        result = plan_workflow(spec) if payload.dry_run else execute_workflow(spec, payload.inputs)
        return result.model_dump()
    except WorkflowValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/domains/pangenome/analyze")
def pangenome_analyze_endpoint(
    payload: PangenomeAnalyzeRequest, _identity=Depends(require_scope("submit"))
) -> dict[str, Any]:
    try:
        return analyze_pangenome_tsv(
            payload.tsv_text,
            gff_text=payload.gff_text,
            core_threshold=payload.core_threshold,
            max_blocks_returned=payload.max_blocks_returned,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
