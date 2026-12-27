"""Standalone durable database-backed worker process.

Run with:
    python -m app.worker.loop

Polls `analysis_jobs` for `status = 'queued'` whose `next_retry_at` has elapsed,
atomically transitions a claimed job to `running` and increments `attempts` via
conditional UPDATE (safe across multiple worker replicas), recovers stale
`running` jobs with bounded retries (preventing poison-pill infinite loops),
and dispatches jobs to their analysis or training runner.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
import signal

from sqlalchemy import or_, select, update

from app.core.config import settings
from app.core.logging import configure_logging
from app.db.base import get_session_factory, init_db
from app.db.models import AnalysisJob
from app.worker.runner import process_analysis_job

logger = logging.getLogger(__name__)

DEFAULT_STALE_SECONDS = 300.0
DEFAULT_MAX_RETRIES = 3
DEFAULT_RETRY_BASE_SECONDS = 2.0
DEFAULT_RETRY_MAX_SECONDS = 60.0
RECOVERY_INTERVAL_CYCLES = 30


async def process_claimed_job(job_id: str) -> None:
    """Dispatch training to its real trainer while preserving the shared DB queue."""
    factory = get_session_factory()
    async with factory() as session:
        result = await session.execute(select(AnalysisJob.job_type).where(AnalysisJob.id == job_id))
        job_type = result.scalar_one_or_none()
    if job_type == "training":
        from app.training.service import execute_training_job

        await execute_training_job(job_id)
        return
    await process_analysis_job(job_id)


def compute_backoff_seconds(
    attempt: int,
    *,
    base_seconds: float = DEFAULT_RETRY_BASE_SECONDS,
    max_seconds: float = DEFAULT_RETRY_MAX_SECONDS,
) -> float:
    """Compute bounded exponential backoff delay in seconds for retry `attempt` (>=1)."""
    exp = max(0, int(attempt) - 1)
    return min(float(max_seconds), float(base_seconds) * (2.0 ** exp))


async def recover_stale_running_jobs(
    stale_after_seconds: float = DEFAULT_STALE_SECONDS,
    base_retry_seconds: float = DEFAULT_RETRY_BASE_SECONDS,
    max_retry_seconds: float = DEFAULT_RETRY_MAX_SECONDS,
) -> int:
    """Recover jobs stuck in `running` longer than `stale_after_seconds`.

    - Jobs with `attempts < max_retries` are requeued with bounded exponential backoff.
    - Jobs with `attempts >= max_retries` are explicitly transitioned to `failed`
      to prevent infinite poison-pill retry loops.
    """
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=stale_after_seconds)
    session_factory = get_session_factory()
    recovered = 0
    failed = 0

    async with session_factory() as session:
        stale_rows = (
            await session.execute(
                select(AnalysisJob).where(
                    AnalysisJob.status == "running",
                    AnalysisJob.updated_at < cutoff,
                )
            )
        ).scalars().all()

        for job in stale_rows:
            attempts = int(job.attempts or 0)
            max_retries = int(job.max_retries or DEFAULT_MAX_RETRIES)
            if attempts >= max_retries:
                reason = (
                    f"Exceeded maximum retries ({attempts}/{max_retries}) after stale running timeout."
                )
                await session.execute(
                    update(AnalysisJob)
                    .where(AnalysisJob.id == job.id, AnalysisJob.status == "running")
                    .values(
                        status="failed",
                        next_retry_at=None,
                        error_message=reason,
                        last_error=reason,
                        message=reason,
                        updated_at=now,
                    )
                )
                failed += 1
            else:
                delay = compute_backoff_seconds(
                    max(1, attempts),
                    base_seconds=base_retry_seconds,
                    max_seconds=max_retry_seconds,
                )
                retry_at = now + timedelta(seconds=delay)
                reason = (
                    f"Job recovered after stale running timeout (attempt {attempts}/{max_retries}); "
                    f"requeued with {delay:.1f}s backoff."
                )
                await session.execute(
                    update(AnalysisJob)
                    .where(AnalysisJob.id == job.id, AnalysisJob.status == "running")
                    .values(
                        status="queued",
                        next_retry_at=retry_at,
                        last_error=reason,
                        message=reason,
                        updated_at=now,
                    )
                )
                recovered += 1

        if stale_rows:
            await session.commit()

    if recovered > 0:
        logger.warning("Recovered %d stale running job(s) back to queued", recovered)
    if failed > 0:
        logger.error("Marked %d stale running job(s) as failed (retries exhausted)", failed)
    return recovered + failed


async def claim_next_queued_job() -> str | None:
    """Atomically claim one eligible queued job (queued -> running, attempts + 1)."""
    now = datetime.now(timezone.utc)
    session_factory = get_session_factory()
    async with session_factory() as session:
        result = await session.execute(
            select(AnalysisJob.id, AnalysisJob.attempts)
            .where(
                AnalysisJob.status == "queued",
                or_(AnalysisJob.next_retry_at.is_(None), AnalysisJob.next_retry_at <= now),
            )
            .order_by(AnalysisJob.created_at.asc())
            .limit(1)
        )
        row = result.first()
        if row is None:
            return None

        job_id, current_attempts = row[0], int(row[1] or 0)
        claim = await session.execute(
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id, AnalysisJob.status == "queued")
            .values(
                status="running",
                attempts=current_attempts + 1,
                next_retry_at=None,
                updated_at=now,
            )
        )
        await session.commit()
        return job_id if claim.rowcount == 1 else None


async def run_worker_loop(
    poll_interval: float = 1.0,
    stale_after_seconds: float = DEFAULT_STALE_SECONDS,
) -> None:
    configure_logging(settings.log_level)
    await init_db()
    await recover_stale_running_jobs(stale_after_seconds=stale_after_seconds)

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    logger.info("HelixHub standalone worker started (poll_interval=%.2fs)", poll_interval)
    cycles = 0
    while not stop_event.is_set():
        cycles += 1
        try:
            if cycles % RECOVERY_INTERVAL_CYCLES == 0:
                await recover_stale_running_jobs(stale_after_seconds=stale_after_seconds)

            job_id = await claim_next_queued_job()
            if job_id is None:
                try:
                    await asyncio.wait_for(stop_event.wait(), timeout=poll_interval)
                except asyncio.TimeoutError:
                    continue
                continue
            await process_claimed_job(job_id)
        except Exception:
            logger.exception("Unhandled error in worker loop; backing off before continuing")
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=min(5.0, max(0.5, poll_interval)))
            except asyncio.TimeoutError:
                continue

    logger.info("HelixHub standalone worker stopped cleanly.")


if __name__ == "__main__":
    asyncio.run(run_worker_loop())
