from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api.routes import (
    analysis,
    health,
    intelligence,
    jobs,
    models,
    platform,
    sequences,
    training,
    vertical_ai,
)
from app.core.config import settings
from app.core.logging import configure_logging
from app.core.middleware import RateLimitMiddleware
from app.db.base import init_db

configure_logging(settings.log_level)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    description="Protein-first open platform for biological AI and reproducible bioinformatics.",
    version=__version__,
    lifespan=lifespan,
)
app.add_middleware(RateLimitMiddleware, requests_per_minute=settings.rate_limit_per_minute)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)
app.include_router(health.router)
app.include_router(models.router)
app.include_router(sequences.router)
app.include_router(jobs.router)
app.include_router(analysis.router)
app.include_router(intelligence.router)
app.include_router(platform.router)
app.include_router(vertical_ai.router)
app.include_router(training.router)
