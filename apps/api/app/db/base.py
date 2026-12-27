import asyncio
import logging
from collections.abc import AsyncIterator
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """SQLAlchemy 2.0 declarative base (Alembic target_metadata)."""


_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_async_engine(
            settings.database_url, echo=False, future=True, pool_pre_ping=True, pool_recycle=1800
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(),
            class_=AsyncSession,
            expire_on_commit=False,
        )
    return _session_factory


def configure_database(database_url: str) -> None:
    """Rebind the async engine (useful for integration tests using sqlite+aiosqlite)."""
    global _engine, _session_factory
    _engine = create_async_engine(
        database_url, echo=False, future=True, pool_pre_ping=True, pool_recycle=1800
    )
    _session_factory = async_sessionmaker(
        _engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )


async def init_db() -> None:
    """Initialize schema after PostgreSQL is reachable, retrying brief startup races."""
    from . import models  # noqa: F401

    is_production = settings.app_env.lower() == "production"
    delays = (1, 2, 4, 8, 12)
    for attempt, delay in enumerate((*delays, None), start=1):
        try:
            async with get_engine().begin() as conn:
                if is_production:
                    # Production schema changes are managed strictly by Alembic migrations.
                    await conn.execute(text("SELECT 1"))
                else:
                    await conn.run_sync(Base.metadata.create_all)
            if is_production:
                logger.info("Database connection verified (schema managed by Alembic migrations)")
            else:
                logger.info("Database connection verified and dev/test schema initialized")
            return
        except (SQLAlchemyError, OSError) as exc:
            if delay is None:
                logger.exception("Database initialization failed after %s attempts", attempt)
                raise RuntimeError(
                    "Database initialization failed. Verify DATABASE_URL uses the Render "
                    "internal hostname and that the PostgreSQL database is available."
                ) from exc
            logger.warning(
                "Database unavailable during startup (attempt %s); retrying in %ss",
                attempt, delay,
            )
            await asyncio.sleep(delay)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with get_session_factory()() as session:
        yield session
