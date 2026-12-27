"""Safely adopt pre-Alembic databases, then apply all pending migrations."""
from __future__ import annotations

import asyncio
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings


def _alembic_config() -> Config:
    root = Path(__file__).resolve().parents[2]
    config = Config(str(root / "alembic.ini"))
    config.set_main_option("script_location", str(root / "migrations"))
    return config


async def _detect_legacy_revision() -> str | None:
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)
    try:
        async with engine.connect() as connection:
            def inspect_schema(sync_connection):
                inspector = inspect(sync_connection)
                tables = set(inspector.get_table_names())
                if "alembic_version" in tables or not (
                    {"analysis_jobs", "msa_cache_entries"} & tables
                ):
                    return None
                core_tables = {"analysis_jobs", "msa_cache_entries"}
                if tables & core_tables and not core_tables <= tables:
                    raise RuntimeError(
                        "Partial legacy HelixHub schema detected; back up and repair the "
                        "database before applying migrations."
                    )
                jobs = {column["name"] for column in inspector.get_columns("analysis_jobs")} if "analysis_jobs" in tables else set()
                msa = {column["name"] for column in inspector.get_columns("msa_cache_entries")} if "msa_cache_entries" in tables else set()
                # create_all() on the current ORM may have created the latest schema already.
                retry_columns = {"tenant_id", "attempts", "max_retries", "next_retry_at", "last_error"}
                if retry_columns <= jobs and "tenant_id" in msa:
                    return "0004_msa_tenant_isolation"
                if retry_columns <= jobs:
                    return "0003_job_retry_fields"
                if "tenant_id" in jobs:
                    return "0002_analysis_job_tenant"
                return "0001_initial"
            return await connection.run_sync(inspect_schema)
    finally:
        await engine.dispose()


def main() -> None:
    config = _alembic_config()
    legacy_revision = asyncio.run(_detect_legacy_revision())
    if legacy_revision:
        command.stamp(config, legacy_revision)
    command.upgrade(config, "head")


if __name__ == "__main__":
    main()
