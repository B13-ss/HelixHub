"""Async background job runner transitioning queued -> running -> completed | failed.

Always computes real deterministic biophysics. Invokes ESM2Adapter for real
embeddings, 20 x L token probability heatmaps, and zero-shot delta log P variant
scoring ONLY when HELIX_ENABLE_LOCAL_ESM=true and torch/transformers are installed.
"""

from __future__ import annotations

import json
import logging
from sqlalchemy import select

from app.adapters.esm2 import ESM2Adapter, esm2_adapter
from app.adapters.esmc import ESMCAdapter, esmc_adapter


def get_adapter_for_model(model_id: str | None):
    if model_id and model_id.lower().startswith("esmc"):
        return ESMCAdapter(model_id=model_id)
    if model_id and model_id.lower().startswith("esm2"):
        return ESM2Adapter(model_id=model_id)
    return esm2_adapter
from app.biophysics import compute_biophysics, compute_mutation_deltas
from app.db.base import get_session_factory
from app.db.models import AnalysisJob
from app.storage.s3 import artifact_store

logger = logging.getLogger(__name__)


def _try_store_json(key: str, data: dict) -> str | None:
    try:
        return artifact_store.put_bytes(
            key,
            json.dumps(data).encode("utf-8"),
            content_type="application/json",
        )
    except Exception:
        return None


async def process_analysis_job(job_id: str) -> None:
    session_factory = get_session_factory()
    async with session_factory() as session:
        result = await session.execute(select(AnalysisJob).where(AnalysisJob.id == job_id))
        job = result.scalar_one_or_none()
        if job is None:
            return

        job.status = "running"
        await session.commit()

        try:
            payload = job.request_payload or {}
            sequence = payload.get("sequence", "")
            bio = compute_biophysics(sequence)
            active_adapter = get_adapter_for_model(job.model_id)

            if job.job_type == "in_silico_mutagenesis":
                mutations = payload.get("mutations", [])
                deltas = compute_mutation_deltas(sequence, mutations)
                bio["mutation_deltas"] = deltas
                job.biophysics_payload = bio

                scored = active_adapter.score_mutations(sequence, mutations)
                job.adapter_configured = bool(scored["adapter_configured"])
                job.provenance_payload = scored.get("provenance")
                job.result_payload = {
                    "mutation_deltas": deltas,
                    "mutation_scores": scored.get("mutation_scores"),
                    "neural_logits_available": job.adapter_configured,
                }
                job.message = (
                    "Completed deterministic biophysics + zero-shot ESM-2 delta log P scoring."
                    if job.adapter_configured
                    else "Completed deterministic biophysics. Neural delta log P skipped (adapter_configured=false)."
                )

            elif job.job_type == "protein_embedding":
                job.biophysics_payload = bio
                emb = active_adapter.embed(
                    sequence,
                    pooling=payload.get("pooling", "mean"),
                    layers=payload.get("layers", [-1]),
                    include_projection=bool(payload.get("include_projection", True)),
                )
                job.adapter_configured = bool(emb["adapter_configured"])
                job.provenance_payload = emb.get("provenance")
                if job.adapter_configured and emb.get("embedding") is not None:
                    job.artifact_uri = _try_store_json(
                        f"embeddings/{job.sequence_sha256}/{job.id}.json",
                        {"shape": emb["shape"], "embedding": emb["embedding"], "provenance": emb["provenance"]},
                    )
                job.result_payload = {
                    "shape": emb.get("shape"),
                    "projection": emb.get("projection"),
                }
                job.message = (
                    "Completed deterministic biophysics + real ESM-2 embeddings."
                    if job.adapter_configured
                    else "Completed deterministic biophysics. Neural embeddings skipped (adapter_configured=false)."
                )

            elif job.job_type == "token_probabilities":
                job.biophysics_payload = bio
                prob = active_adapter.token_probabilities(
                    sequence,
                    temperature=float(payload.get("temperature", 1.0)),
                )
                job.adapter_configured = bool(prob["adapter_configured"])
                job.provenance_payload = prob.get("provenance")
                if job.adapter_configured and prob.get("matrix") is not None:
                    job.artifact_uri = _try_store_json(
                        f"probabilities/{job.sequence_sha256}/{job.id}.json",
                        {
                            "alphabet": prob["alphabet"],
                            "positions": prob["positions"],
                            "matrix": prob["matrix"],
                            "provenance": prob["provenance"],
                        },
                    )
                job.result_payload = {
                    "alphabet": prob.get("alphabet"),
                    "positions": prob.get("positions"),
                    "matrix": prob.get("matrix"),
                }
                job.message = (
                    "Completed deterministic biophysics + real 20 x L token probabilities."
                    if job.adapter_configured
                    else "Completed deterministic biophysics. Neural token probabilities skipped (adapter_configured=false)."
                )

            else:
                job.biophysics_payload = bio
                job.adapter_configured = active_adapter.is_configured
                job.result_payload = {}
                job.message = "Completed deterministic biophysics."

            job.status = "completed"
            await session.commit()
            logger.info("Processed v0.3 job", extra={"job_id": job.id, "sequence_sha256": job.sequence_sha256})
        except Exception as exc:  # pragma: no cover
            logger.exception("Job execution failed", extra={"job_id": job_id})
            job.status = "failed"
            job.error_message = str(exc)
            job.message = f"Job failed: {exc}"
            await session.commit()
