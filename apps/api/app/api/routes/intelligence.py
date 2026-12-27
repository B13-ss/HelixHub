from typing import Any, Literal
from uuid import uuid4
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, Field

from app.services.comparisons import compare_proteins
from app.services.evolution_intelligence import analyze_msa_conservation
from app.services.mutation_intelligence import analyze_mutations
from app.services.orchestrator import run_intelligence_pipeline
from app.services.sequence_intelligence import analyze_sequence_intelligence
from app.services.structure_intelligence import inspect_pdb_structure
from app.core.auth import require_scope
from app.core.auth import ApiIdentity
from app.db.base import get_db
from app.db.models import AnalysisJob

router = APIRouter(prefix="/api/v1", tags=["intelligence"])


class SequenceIntelligenceRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=100_000)
    window: int = Field(default=9, ge=3, le=51)


class StructureInspectRequest(BaseModel):
    pdb_text: str = Field(min_length=10, max_length=10_000_000)
    contact_cutoff_angstrom: float = Field(default=8.0, ge=3.0, le=20.0)
    min_seq_separation: int = Field(default=6, ge=1, le=50)
    focus_residue: int | None = Field(default=None, ge=1)
    focus_chain: str | None = Field(default=None, max_length=8)
    bfactor_mode: Literal["auto", "plddt", "experimental_bfactor"] = "auto"
    structure_format: Literal["auto", "pdb", "mmcif"] = "auto"


class ProteinComparisonRequest(BaseModel):
    sequence_a: str = Field(min_length=1, max_length=10_000)
    sequence_b: str = Field(min_length=1, max_length=10_000)
    pdb_a: str | None = None
    pdb_b: str | None = None
    chain_a: str | None = None
    chain_b: str | None = None


class EvolutionRequest(BaseModel):
    alignment_text: str = Field(min_length=5, max_length=10_000_000)
    target_positions: list[int] | None = None


class MutationIntelligenceRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=100_000)
    mutations: list[str | dict[str, Any]] = Field(min_length=1, max_length=200)
    context_window: int = Field(default=5, ge=1, le=25)
    structure_text: str | None = None
    focus_chain: str | None = None
    bfactor_mode: Literal["auto", "plddt", "experimental_bfactor"] = "auto"
    msa_text: str | None = None
    model_id: str | None = None
    enable_neural: bool = False
    experimental_measurements: dict[str, float] | None = None


class OrchestrateRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=100_000)
    mutations: list[str | dict[str, Any]] | None = None
    structure_text: str | None = None
    focus_chain: str | None = None
    bfactor_mode: Literal["auto", "plddt", "experimental_bfactor"] = "auto"
    msa_text: str | None = None
    model_id: str | None = None
    enable_neural: bool = False
    experimental_measurements: dict[str, float] | None = None
    persist_run: bool = False


@router.post("/intelligence/sequence")
def run_sequence_intelligence(payload: SequenceIntelligenceRequest, _identity=Depends(require_scope("submit"))) -> dict:
    try:
        return analyze_sequence_intelligence(payload.sequence, window=payload.window)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/intelligence/structure/inspect")
def run_structure_inspect(payload: StructureInspectRequest, _identity=Depends(require_scope("submit"))) -> dict:
    try:
        return inspect_pdb_structure(
            payload.pdb_text,
            contact_cutoff_angstrom=payload.contact_cutoff_angstrom,
            min_seq_separation=payload.min_seq_separation,
            focus_residue=payload.focus_residue,
            focus_chain=payload.focus_chain,
            bfactor_mode=payload.bfactor_mode,
            structure_format=payload.structure_format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/comparisons")
def run_protein_comparison(payload: ProteinComparisonRequest, _identity=Depends(require_scope("submit"))) -> dict:
    try:
        return compare_proteins(
            payload.sequence_a,
            payload.sequence_b,
            pdb_a=payload.pdb_a,
            pdb_b=payload.pdb_b,
            chain_a=payload.chain_a,
            chain_b=payload.chain_b,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/intelligence/evolution")
def run_evolution_intelligence(payload: EvolutionRequest, _identity=Depends(require_scope("submit"))) -> dict:
    try:
        return analyze_msa_conservation(
            payload.alignment_text,
            target_positions=payload.target_positions,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/intelligence/mutations")
def run_mutation_intelligence(payload: MutationIntelligenceRequest, _identity=Depends(require_scope("submit"))) -> dict:
    try:
        return analyze_mutations(
            payload.sequence,
            payload.mutations,
            context_window=payload.context_window,
            structure_text=payload.structure_text,
            focus_chain=payload.focus_chain,
            bfactor_mode=payload.bfactor_mode,
            msa_text=payload.msa_text,
            model_id=payload.model_id,
            enable_neural=payload.enable_neural,
            experimental_measurements=payload.experimental_measurements,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/intelligence/orchestrate")
async def run_orchestrated_analysis(payload: OrchestrateRequest, db: AsyncSession = Depends(get_db), identity: ApiIdentity = Depends(require_scope("submit"))) -> dict:
    try:
        report = run_intelligence_pipeline(
            payload.sequence,
            mutations=payload.mutations,
            structure_text=payload.structure_text,
            focus_chain=payload.focus_chain,
            bfactor_mode=payload.bfactor_mode,
            msa_text=payload.msa_text,
            model_id=payload.model_id,
            enable_neural=payload.enable_neural,
            experimental_measurements=payload.experimental_measurements,
        )
        if payload.persist_run:
            job_id = str(uuid4())
            neural = report.get("mutations", {}).get("neural_model", {}) if report.get("mutations") else {}
            db.add(AnalysisJob(
                id=job_id,
                tenant_id=identity.tenant_id,
                job_type="intelligence_orchestration",
                status="completed",
                model_id=payload.model_id or "deterministic",
                sequence_sha256=report["input_sequence_sha256"],
                sequence_length=int(report.get("sequence", {}).get("length", len(payload.sequence))),
                request_payload=payload.model_dump(exclude={"persist_run"}),
                result_payload=report,
                provenance_payload=neural.get("provenance"),
                adapter_configured=bool(neural.get("adapter_configured")),
                message="Orchestration run persisted; evidence blocks retain their original provenance.",
            ))
            await db.commit()
            report["persisted_job_id"] = job_id
        return report
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
