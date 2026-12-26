"""Standalone durable database-backed worker process.

Run with:
    python -m app.worker.loop

Polls `analysis_jobs` for `status = 'queued'`, atomically transitions a claimed
job to `running` via conditional UPDATE (safe across multiple worker replicas),
recovers stale `running` jobs left behind by crashed workers, and executes
`process_analysis_job`.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
import signal

from sqlalchemy import select, update

from app.core.config import settings
from app.core.logging import configure_logging
from app.db.base import get_session_factory, init_db
from app.db.models import AnalysisJob
from app.worker.runner import process_analysis_job

logger = logging.getLogger(__name__)

DEFAULT_STALE_SECONDS = 300.0
RECOVERY_INTERVAL_CYCLES = 30


async def recover_stale_running_jobs(stale_after_seconds: float = DEFAULT_STALE_SECONDS) -> int:
    """Requeue jobs stuck in `running` longer than `stale_after_seconds`."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=stale_after_seconds)
    session_factory = get_session_factory()
    async with session_factory() as session:
        result = await session.execute(
            update(AnalysisJob)
            .where(AnalysisJob.status == "running", AnalysisJob.updated_at < cutoff)
            .values(
                status="queued",
                updated_at=now,
                message="Job recovered after stale running timeout; requeued for execution.",
            )
        )
        await session.commit()
        count = int(result.rowcount or 0)
        if count > 0:
            logger.warning("Recovered %d stale running job(s) back to queued", count)
        return count


async def claim_next_queued_job() -> str | None:
    """Atomically claim one queued job by transitioning queued -> running."""
    now = datetime.now(timezone.utc)
    session_factory = get_session_factory()
    async with session_factory() as session:
        result = await session.execute(
            select(AnalysisJob.id)
            .where(AnalysisJob.status == "queued")
            .order_by(AnalysisJob.created_at.asc())
            .limit(1)
        )
        job_id = result.scalar_one_or_none()
        if job_id is None:
            return None

        claim = await session.execute(
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id, AnalysisJob.status == "queued")
            .values(status="running", updated_at=now)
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
        if cycles % RECOVERY_INTERVAL_CYCLES == 0:
            await recover_stale_running_jobs(stale_after_seconds=stale_after_seconds)

        job_id = await claim_next_queued_job()
        if job_id is None:
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=poll_interval)
            except asyncio.TimeoutError:
                continue
            continue
        await process_analysis_job(job_id)

    logger.info("HelixHub standalone worker stopped cleanly.")


if __name__ == "__main__":
    asyncio.run(run_worker_loop())
