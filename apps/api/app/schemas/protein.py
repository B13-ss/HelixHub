from pydantic import BaseModel, Field


class SequenceValidationRequest(BaseModel):
    sequence: str = Field(min_length=1, max_length=100_000)
    sequence_id: str | None = Field(default=None, max_length=128)


class SequenceValidationResponse(BaseModel):
    valid: bool
    length: int
    sha256: str
    normalized_sequence: str
    invalid_symbols: list[str]
    ambiguous_symbols: list[str]
    message: str
