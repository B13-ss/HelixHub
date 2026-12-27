from fastapi import APIRouter, Depends
from app.core.auth import require_scope
from app.schemas.protein import SequenceValidationRequest, SequenceValidationResponse
from app.services.proteins import validate_protein_sequence

router = APIRouter(prefix="/api/v1/sequences", tags=["sequences"])


@router.post("/validate", response_model=SequenceValidationResponse)
def validate_sequence(payload: SequenceValidationRequest, _identity=Depends(require_scope("submit"))) -> dict:
    return validate_protein_sequence(payload.sequence)
