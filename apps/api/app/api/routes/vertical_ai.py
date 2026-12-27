"""Vertical AI model discovery and deterministic task recommendation routes (v1.5.1)."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.model_runtime.vertical_catalog import (
    find_vertical_model,
    list_vertical_models,
    recommend_vertical_models,
    summarize_vertical_domains,
)

router = APIRouter(prefix="/api/v1/vertical-ai", tags=["vertical-ai"])


class VerticalRecommendRequest(BaseModel):
    task: str = Field(
        min_length=2,
        max_length=64,
        description=(
            "Examples: mutation_scoring, protein_embedding, structure_prediction, "
            "inverse_folding, dna_variant_effect, single_cell_annotation, ligand_docking"
        ),
    )
    has_gpu: bool = False
    allow_license_review: bool = True


@router.get("/domains")
def get_vertical_domains() -> dict[str, Any]:
    domains = summarize_vertical_domains()
    return {"count": len(domains), "items": domains}


@router.get("/models")
def get_vertical_models(
    domain: str | None = Query(default=None, max_length=64),
    task: str | None = Query(default=None, max_length=64),
    cpu_compatible: bool | None = Query(default=None),
) -> dict[str, Any]:
    items = list_vertical_models(
        domain=domain, task=task, cpu_compatible=cpu_compatible
    )
    return {"count": len(items), "items": items}


@router.get("/models/{model_id}")
def get_vertical_model(model_id: str) -> dict[str, Any]:
    item = find_vertical_model(model_id)
    if item is None:
        raise HTTPException(
            status_code=404, detail=f"Unknown vertical AI model: {model_id}"
        )
    return item


@router.post("/recommend")
def recommend_models(payload: VerticalRecommendRequest) -> dict[str, Any]:
    items = recommend_vertical_models(
        payload.task.strip(),
        has_gpu=payload.has_gpu,
        allow_license_review=payload.allow_license_review,
    )
    return {
        "task": payload.task.strip(),
        "has_gpu": payload.has_gpu,
        "allow_license_review": payload.allow_license_review,
        "recommendation_engine": "deterministic_rule_based_v1",
        "count": len(items),
        "items": items,
        "note": (
            "No matching vertical AI model for the current hardware/license filters."
            if not items
            else "Ranked by implemented adapter availability, license readiness, and hardware fit."
        ),
    }
