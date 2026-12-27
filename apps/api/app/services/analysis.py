from __future__ import annotations

from uuid import uuid4
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from helix.sequence import STANDARD_AA
from app.biophysics import compute_biophysics, compute_mutation_deltas
from app.db.models import AnalysisJob, MsaCacheEntry
from app.storage.s3 import S3ArtifactStore, artifact_store, count_alignment_depth
from .catalog import find_model
from .proteins import validate_protein_sequence

STANDARD_ALPHABET = sorted(STANDARD_AA)


def _require_model_and_sequence(model_id: str, sequence: str) -> tuple[dict, dict]:
    model = find_model(model_id)
    if model is None:
        raise ValueError(f"Unknown model_id: {model_id}")
    validation = validate_protein_sequence(sequence)
    if not validation["valid"]:
        raise ValueError("Invalid protein sequence: " + validation["message"])
    return model, validation



def extract_first_msa_query_sha256(content: bytes, fmt: str) -> str | None:
    """Extract first query sequence from .a3m/.fasta (stripping gaps & lowercase insertions) and return SHA-256."""
    if fmt not in ("a3m", "fasta"):
        return None
    text = content.decode("utf-8", errors="ignore")
    chunks: list[str] = []
    started = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith(">"):
            if started:
                break
            started = True
            continue
        if started:
            # In A3M format lowercase letters denote insertions; strip gaps '-' and '.'
            cleaned = "".join(ch for ch in line if ch.isupper())
            chunks.append(cleaned)
    query = "".join(chunks)
    if not query:
        return None
    validation = validate_protein_sequence(query)
    return validation["sha256"] if validation["valid"] else None


def _validate_sha256(sequence_sha256: str) -> str:
    digest = sequence_sha256.strip().lower()
    if len(digest) != 64 or any(ch not in "0123456789abcdef" for ch in digest):
        raise ValueError("sequence_sha256 must be a valid 64-character lowercase hex SHA-256 digest.")
    return digest


def _serialize_embedding_job(job: AnalysisJob) -> dict:
    req = job.request_payload or {}
    res = job.result_payload or {}
    return {
        "id": job.id,
        "status": job.status,
        "model_id": job.model_id,
        "sequence_sha256": job.sequence_sha256,
        "length": job.sequence_length,
        "layers": req.get("layers", [-1]),
        "pooling": req.get("pooling", "mean"),
        "include_projection": bool(req.get("include_projection", False)),
        "artifact_uri": job.artifact_uri,
        "shape": res.get("shape"),
        "projection": res.get("projection"),
        "biophysics": job.biophysics_payload,
        "provenance": job.provenance_payload,
        "adapter_configured": job.adapter_configured,
        "message": job.message,
    }


def _serialize_mutagenesis_job(job: AnalysisJob) -> dict:
    req = job.request_payload or {}
    res = job.result_payload or {}
    return {
        "id": job.id,
        "status": job.status,
        "model_id": job.model_id,
        "sequence_sha256": job.sequence_sha256,
        "length": job.sequence_length,
        "mutations": req.get("mutations", []),
        "outputs": req.get("outputs", ["logits", "metrics"]),
        "mutation_scores": res.get("mutation_scores"),
        "artifact_uri": job.artifact_uri,
        "biophysics": job.biophysics_payload,
        "provenance": job.provenance_payload,
        "adapter_configured": job.adapter_configured,
        "message": job.message,
    }


def _serialize_probability_job(job: AnalysisJob) -> dict:
    res = job.result_payload or {}
    return {
        "id": job.id,
        "status": job.status,
        "model_id": job.model_id,
        "sequence_sha256": job.sequence_sha256,
        "length": job.sequence_length,
        "alphabet": res.get("alphabet") or STANDARD_ALPHABET,
        "positions": res.get("positions"),
        "matrix": res.get("matrix"),
        "artifact_uri": job.artifact_uri,
        "biophysics": job.biophysics_payload,
        "provenance": job.provenance_payload,
        "adapter_configured": job.adapter_configured,
        "message": job.message,
    }


async def queue_embedding_job(
    db: AsyncSession,
    sequence: str,
    model_id: str,
    layers: list[int],
    pooling: str,
    include_projection: bool,
    tenant_id: str = "public",
) -> dict:
    _, validation = _require_model_and_sequence(model_id, sequence)
    job = AnalysisJob(
        id=str(uuid4()),
        tenant_id=tenant_id,
        job_type="protein_embedding",
        status="queued",
        model_id=model_id,
        sequence_sha256=validation["sha256"],
        sequence_length=validation["length"],
        request_payload={
            "sequence": validation["normalized_sequence"],
            "layers": layers,
            "pooling": pooling,
            "include_projection": include_projection,
        },
        biophysics_payload=compute_biophysics(validation["normalized_sequence"]),
        adapter_configured=False,
        message="Embedding job queued with deterministic biophysics baseline.",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return _serialize_embedding_job(job)


async def queue_token_probability_job(
    db: AsyncSession,
    sequence: str,
    model_id: str,
    temperature: float,
    tenant_id: str = "public",
) -> dict:
    _, validation = _require_model_and_sequence(model_id, sequence)
    job = AnalysisJob(
        id=str(uuid4()),
        tenant_id=tenant_id,
        job_type="token_probabilities",
        status="queued",
        model_id=model_id,
        sequence_sha256=validation["sha256"],
        sequence_length=validation["length"],
        request_payload={
            "sequence": validation["normalized_sequence"],
            "temperature": temperature,
        },
        biophysics_payload=compute_biophysics(validation["normalized_sequence"]),
        adapter_configured=False,
        message=f"Token probability job queued (T={temperature}).",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return _serialize_probability_job(job)


async def lookup_msa_cache(
    db: AsyncSession,
    sequence_sha256: str,
    database_bundle: str,
    store: S3ArtifactStore = artifact_store,
    tenant_id: str = "public",
) -> dict:
    digest = _validate_sha256(sequence_sha256)
    result = await db.execute(
        select(MsaCacheEntry).where(
            MsaCacheEntry.tenant_id == tenant_id,
            MsaCacheEntry.sequence_sha256 == digest,
            MsaCacheEntry.database_bundle == database_bundle,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        return {
            "sequence_sha256": digest,
            "database_bundle": database_bundle,
            "cache_hit": False,
            "format": None,
            "depth": None,
            "size_bytes": None,
            "artifact_uri": None,
            "presigned_url": None,
            "created_at": None,
            "message": "No cached MSA artifact found for this sequence digest and database bundle.",
        }

    try:
        presigned_url = store.presign_get(entry.artifact_key)
    except Exception:
        presigned_url = None

    return {
        "sequence_sha256": entry.sequence_sha256,
        "database_bundle": entry.database_bundle,
        "cache_hit": True,
        "format": entry.format,
        "depth": entry.depth,
        "size_bytes": entry.size_bytes,
        "artifact_uri": store.uri_for(entry.artifact_key),
        "presigned_url": presigned_url,
        "created_at": entry.created_at.isoformat(),
        "message": f"Cache hit ({entry.depth} sequences, {entry.format}).",
    }


async def store_msa_artifact(
    db: AsyncSession,
    sequence_sha256: str,
    database_bundle: str,
    filename: str,
    content: bytes,
    store: S3ArtifactStore = artifact_store,
    tenant_id: str = "public",
) -> dict:
    digest = _validate_sha256(sequence_sha256)
    if not content:
        raise ValueError("Uploaded MSA file is empty.")

    if not database_bundle or len(database_bundle) > 128 or any(
        not (ch.isalnum() or ch in "._-") for ch in database_bundle
    ):
        raise ValueError("database_bundle must use only letters, digits, dot, underscore or hyphen.")

    lower_name = (filename or "alignment.a3m").lower()
    if lower_name.endswith((".sto", ".stockholm")):
        fmt = "sto"
    elif lower_name.endswith((".fa", ".fasta")):
        fmt = "fasta"
    elif lower_name.endswith(".a3m"):
        fmt = "a3m"
    else:
        raise ValueError("Unsupported MSA format. Use .a3m, .sto, .stockholm, .fa or .fasta.")

    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError("MSA upload must be valid UTF-8 text.") from exc
    if fmt == "sto":
        if not text.lstrip().startswith("# STOCKHOLM 1.0"):
            raise ValueError("Stockholm uploads must start with '# STOCKHOLM 1.0'.")
    elif not text.lstrip().startswith(">"):
        raise ValueError("FASTA/A3M uploads must start with a FASTA header ('>').")

    query_sha = extract_first_msa_query_sha256(content, fmt)
    if fmt in ("a3m", "fasta") and query_sha is None:
        raise ValueError("Could not extract a valid query sequence from the MSA upload.")
    if query_sha is not None and query_sha != digest:
        raise ValueError(
            f"MSA query sequence SHA-256 ({query_sha[:12]}...) does not match target digest ({digest[:12]}...)."
        )
    depth = count_alignment_depth(content, fmt)
    if depth < 1:
        raise ValueError("MSA upload does not contain any alignment records.")
    key = store.msa_key(database_bundle, digest, fmt, tenant_id=tenant_id)
    store.put_bytes(key, content, content_type="text/plain; charset=utf-8")

    result = await db.execute(
        select(MsaCacheEntry).where(
            MsaCacheEntry.tenant_id == tenant_id,
            MsaCacheEntry.sequence_sha256 == digest,
            MsaCacheEntry.database_bundle == database_bundle,
        )
    )
    entry = result.scalar_one_or_none()
    if entry is None:
        entry = MsaCacheEntry(
            id=str(uuid4()),
            tenant_id=tenant_id,
            sequence_sha256=digest,
            database_bundle=database_bundle,
            format=fmt,
            depth=depth,
            size_bytes=len(content),
            artifact_key=key,
        )
        db.add(entry)
    else:
        entry.format = fmt
        entry.depth = depth
        entry.size_bytes = len(content)
        entry.artifact_key = key

    await db.commit()
    await db.refresh(entry)
    return await lookup_msa_cache(db, digest, database_bundle, store=store, tenant_id=tenant_id)


async def queue_mutagenesis_job(
    db: AsyncSession,
    sequence: str,
    model_id: str,
    mutations: list[dict],
    outputs: list[str],
    tenant_id: str = "public",
) -> dict:
    _, validation = _require_model_and_sequence(model_id, sequence)
    normalized = validation["normalized_sequence"]
    seq_len = validation["length"]

    for mut in mutations:
        pos = mut["position"]
        wt = mut["wildtype"]
        mt = mut["mutant"]
        if pos > seq_len:
            raise ValueError(f"Mutation position {pos} exceeds sequence length {seq_len}.")
        actual_wt = normalized[pos - 1]
        if wt != actual_wt:
            raise ValueError(
                f"Wildtype mismatch at position {pos}: expected '{actual_wt}', got '{wt}'."
            )
        if mt not in STANDARD_AA:
            raise ValueError(
                f"Mutant residue '{mt}' at position {pos} is not in the standard 20 amino-acid alphabet."
            )
        if wt == mt:
            raise ValueError(f"Synonymous no-op mutation {wt}{pos}{mt} is not allowed.")

    bio = compute_biophysics(normalized)
    bio["mutation_deltas"] = compute_mutation_deltas(normalized, mutations)

    job = AnalysisJob(
        id=str(uuid4()),
        tenant_id=tenant_id,
        job_type="in_silico_mutagenesis",
        status="queued",
        model_id=model_id,
        sequence_sha256=validation["sha256"],
        sequence_length=seq_len,
        request_payload={
            "sequence": normalized,
            "mutations": mutations,
            "outputs": outputs,
        },
        biophysics_payload=bio,
        adapter_configured=False,
        message="In-silico mutagenesis job queued with deterministic physicochemical delta profile.",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return _serialize_mutagenesis_job(job)


async def get_mutagenesis_job(db: AsyncSession, job_id: str, tenant_id: str = "public") -> dict | None:
    result = await db.execute(
        select(AnalysisJob).where(
            AnalysisJob.id == job_id,
            AnalysisJob.job_type == "in_silico_mutagenesis",
            AnalysisJob.tenant_id == tenant_id,
        )
    )
    job = result.scalar_one_or_none()
    return _serialize_mutagenesis_job(job) if job is not None else None


async def get_embedding_job(db: AsyncSession, job_id: str, tenant_id: str = "public") -> dict | None:
    result = await db.execute(
        select(AnalysisJob).where(
            AnalysisJob.id == job_id,
            AnalysisJob.job_type == "protein_embedding",
            AnalysisJob.tenant_id == tenant_id,
        )
    )
    job = result.scalar_one_or_none()
    return _serialize_embedding_job(job) if job is not None else None


async def get_token_probability_job(db: AsyncSession, job_id: str, tenant_id: str = "public") -> dict | None:
    result = await db.execute(
        select(AnalysisJob).where(
            AnalysisJob.id == job_id,
            AnalysisJob.job_type == "token_probabilities",
            AnalysisJob.tenant_id == tenant_id,
        )
    )
    job = result.scalar_one_or_none()
    return _serialize_probability_job(job) if job is not None else None
