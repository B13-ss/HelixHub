import re
import secrets
import httpx
from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Header,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from pydantic import BaseModel, Field
from helix.fasta import FastaFormatError, parse_fasta
from helix.sequence import validate_protein_sequence
from app.biophysics import compute_biophysics
from app.core.config import settings
from app.core.auth import ApiIdentity, require_scope
from app.db.base import get_db
from app.schemas.analysis import (
    EmbeddingJobRequest,
    EmbeddingJobResponse,
    MsaCacheLookupResponse,
    MutagenesisJobRequest,
    MutagenesisJobResponse,
    TokenProbabilityHeatmapResponse,
    TokenProbabilityRequest,
)
from app.services.analysis import (
    get_embedding_job,
    get_mutagenesis_job,
    get_token_probability_job,
    lookup_msa_cache,
    queue_embedding_job,
    queue_mutagenesis_job,
    queue_token_probability_job,
    store_msa_artifact,
)
from app.worker.runner import process_analysis_job

router = APIRouter(prefix="/api/v1", tags=["analysis"])

UNIPROT_RE = re.compile(r"^[A-Z0-9]{6,10}$")


def verify_upload_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    expected_key: str | None = None,
) -> None:
    """Legacy helper retained for downstream compatibility; routes use scoped API keys."""
    configured = settings.helix_upload_api_key if expected_key is None else expected_key
    if configured and (not x_api_key or not secrets.compare_digest(x_api_key, configured)):
        raise HTTPException(status_code=401, detail="Missing or invalid X-API-Key header for MSA upload.")



@router.post("/embeddings", response_model=EmbeddingJobResponse, status_code=202)
async def create_embedding_job(
    payload: EmbeddingJobRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    try:
        job = await queue_embedding_job(
            db=db,
            sequence=payload.sequence,
            model_id=payload.model_id,
            layers=payload.layers,
            pooling=payload.pooling,
            include_projection=payload.include_projection,
            tenant_id=identity.tenant_id,
        )
        if settings.helix_run_in_process_worker:
            background_tasks.add_task(process_analysis_job, job["id"])
        return job
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/token-probabilities",
    response_model=TokenProbabilityHeatmapResponse,
    status_code=202,
)
async def create_token_probability_job(
    payload: TokenProbabilityRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    try:
        job = await queue_token_probability_job(
            db=db,
            sequence=payload.sequence,
            model_id=payload.model_id,
            temperature=payload.temperature,
            tenant_id=identity.tenant_id,
        )
        if settings.helix_run_in_process_worker:
            background_tasks.add_task(process_analysis_job, job["id"])
        return job
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/msa/cache/{sequence_sha256}", response_model=MsaCacheLookupResponse)
async def get_msa_cache(
    sequence_sha256: str,
    database_bundle: str = Query(default="uniref90_mgnify_pdb", max_length=128),
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    try:
        return await lookup_msa_cache(db, sequence_sha256, database_bundle, tenant_id=identity.tenant_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post(
    "/msa/cache/{sequence_sha256}/upload",
    response_model=MsaCacheLookupResponse,
    status_code=201,
)
async def upload_msa_cache(
    sequence_sha256: str,
    file: UploadFile = File(...),
    database_bundle: str = Query(default="uniref90_mgnify_pdb", max_length=128),
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("upload")),
) -> dict:
    try:
        max_bytes = settings.max_msa_upload_bytes
        content = await file.read(max_bytes + 1)
        if len(content) > max_bytes:
            raise HTTPException(status_code=413, detail=f"MSA upload exceeds {max_bytes} bytes")
        return await store_msa_artifact(
            db=db,
            sequence_sha256=sequence_sha256,
            database_bundle=database_bundle,
            filename=file.filename or "alignment.a3m",
            content=content,
            tenant_id=identity.tenant_id,
        )
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Object storage unavailable") from exc


@router.post("/mutagenesis", response_model=MutagenesisJobResponse, status_code=202)
async def create_mutagenesis_job(
    payload: MutagenesisJobRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("submit")),
) -> dict:
    try:
        job = await queue_mutagenesis_job(
            db=db,
            sequence=payload.sequence,
            model_id=payload.model_id,
            mutations=[m.model_dump() for m in payload.mutations],
            outputs=payload.outputs,
            tenant_id=identity.tenant_id,
        )
        if settings.helix_run_in_process_worker:
            background_tasks.add_task(process_analysis_job, job["id"])
        return job
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/mutagenesis/{job_id}", response_model=MutagenesisJobResponse)
async def read_mutagenesis_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    job = await get_mutagenesis_job(db, job_id, tenant_id=identity.tenant_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Mutagenesis job not found")
    return job


@router.get("/structures/alphafold/{uniprot_id}")
async def proxy_alphafold_pdb(uniprot_id: str, _identity: ApiIdentity = Depends(require_scope("read"))) -> Response:
    """Proxy real PDB structures from AlphaFold Protein Structure Database (v4)."""
    accession = uniprot_id.strip().upper()
    if not UNIPROT_RE.match(accession):
        raise HTTPException(status_code=422, detail=f"Invalid UniProt accession: {accession}")

    url = f"https://alphafold.ebi.ac.uk/files/AF-{accession}-F1-model_v4.pdb"
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(url)
            if resp.status_code == 404:
                raise HTTPException(
                    status_code=404,
                    detail=f"No AlphaFold DB v4 structure found for {accession}.",
                )
            resp.raise_for_status()
            return Response(content=resp.text, media_type="chemical/x-pdb")
    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"AlphaFold DB fetch failed: {exc}") from exc


@router.get("/embeddings/{job_id}", response_model=EmbeddingJobResponse)
async def read_embedding_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    job = await get_embedding_job(db, job_id, tenant_id=identity.tenant_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Embedding job not found")
    return job


@router.get("/token-probabilities/{job_id}", response_model=TokenProbabilityHeatmapResponse)
async def read_token_probability_job(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    identity: ApiIdentity = Depends(require_scope("read")),
) -> dict:
    job = await get_token_probability_job(db, job_id, tenant_id=identity.tenant_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Token probability job not found")
    return job


class BatchFastaRequest(BaseModel):
    fasta: str = Field(min_length=1, max_length=500_000)


@router.post("/sequences/batch-compare")
def batch_compare_fasta(payload: BatchFastaRequest, _identity: ApiIdentity = Depends(require_scope("submit"))) -> dict:
    """Parse a multi-record FASTA string and return a side-by-side biophysical leaderboard."""
    try:
        records = parse_fasta(payload.fasta)
    except FastaFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    rows: list[dict] = []
    for rec in records:
        val = validate_protein_sequence(rec.sequence)
        if not val.valid:
            rows.append({
                "id": rec.id,
                "valid": False,
                "length": val.length,
                "sha256": val.sha256,
                "message": val.message,
            })
            continue
        bio = compute_biophysics(val.normalized_sequence)
        rows.append({
            "id": rec.id,
            "valid": True,
            "sha256": val.sha256,
            **bio,
        })
    return {"count": len(rows), "items": rows}


class VariantAuditRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=4096)
    mutations: list[dict] = Field(min_length=1, max_length=256)
    mutation_scores: list[dict] | None = None


@router.post("/mutagenesis/audit")
def audit_variants_endpoint(payload: VariantAuditRequest, _identity: ApiIdentity = Depends(require_scope("submit"))) -> dict:
    """VenusRAR-style deterministic biophysical + optional neural disagreement audit."""
    from app.services.auditor import audit_mutations

    val = validate_protein_sequence(payload.sequence)
    if not val.valid:
        raise HTTPException(status_code=422, detail=val.message)
    try:
        reports = audit_mutations(
            val.normalized_sequence,
            payload.mutations,
            mutation_scores=payload.mutation_scores,
        )
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "sequence_sha256": val.sha256,
        "count": len(reports),
        "disagreements": sum(1 for r in reports if r["disagreement_warning"]),
        "items": reports,
    }
