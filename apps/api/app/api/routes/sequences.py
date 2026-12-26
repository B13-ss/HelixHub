from fastapi import APIRouter
from app.schemas.protein import SequenceValidationRequest, SequenceValidationResponse
from app.services.proteins import validate_protein_sequence

router = APIRouter(prefix="/api/v1/sequences", tags=["sequences"])


@router.post("/validate", response_model=SequenceValidationResponse)
def validate_sequence(payload: SequenceValidationRequest) -> dict:
    return validate_protein_sequence(payload.sequence)
