from helix.sequence import (
    ALLOWED_AA,
    AMBIGUOUS_AA,
    STANDARD_AA,
    validate_protein_sequence as _validate_protein_sequence,
)

__all__ = ["STANDARD_AA", "AMBIGUOUS_AA", "ALLOWED_AA", "validate_protein_sequence"]


def validate_protein_sequence(sequence: str) -> dict:
    return _validate_protein_sequence(sequence).to_dict()
