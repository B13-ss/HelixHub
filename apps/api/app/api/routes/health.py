from fastapi import APIRouter
from app import __version__

router = APIRouter(tags=["system"])


@router.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "helixhub-api", "version": __version__}
