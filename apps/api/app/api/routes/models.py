from fastapi import APIRouter
from app.services.catalog import list_models

router = APIRouter(prefix="/api/v1/models", tags=["models"])


@router.get("")
def get_models() -> dict:
    return {"items": list_models(), "count": len(list_models())}
