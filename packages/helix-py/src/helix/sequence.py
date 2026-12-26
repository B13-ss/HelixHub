import hashlib
from dataclasses import dataclass

STANDARD_AA = frozenset("ACDEFGHIKLMNPQRSTVWY")
AMBIGUOUS_AA = frozenset("BJOUXZ")
ALLOWED_AA = STANDARD_AA | AMBIGUOUS_AA


@dataclass(frozen=True)
class SequenceValidation:
    valid: bool
    normalized_sequence: str
    length: int
    sha256: str
    invalid_symbols: tuple[str, ...]
    ambiguous_symbols: tuple[str, ...]
    message: str

    def to_dict(self) -> dict:
        return {
            "valid": self.valid,
            "length": self.length,
            "sha256": self.sha256,
            "normalized_sequence": self.normalized_sequence,
            "invalid_symbols": list(self.invalid_symbols),
            "ambiguous_symbols": list(self.ambiguous_symbols),
            "message": self.message,
        }


def normalize_protein_sequence(sequence: str) -> str:
    """Remove whitespace and uppercase a protein sequence."""
    return "".join(sequence.split()).upper()


def validate_protein_sequence(sequence: str) -> SequenceValidation:
    normalized = normalize_protein_sequence(sequence)
    invalid = tuple(sorted(set(normalized) - ALLOWED_AA))
    ambiguous = tuple(sorted(set(normalized) & AMBIGUOUS_AA))
    valid = bool(normalized) and not invalid
    digest = hashlib.sha256(normalized.encode("ascii", errors="replace")).hexdigest()

    if not normalized:
        message = "Sequence cannot be empty."
    elif invalid:
        message = "Sequence contains symbols outside the supported amino-acid alphabet."
    elif ambiguous:
        message = "Sequence alphabet is valid, but it contains ambiguous or uncommon symbols."
    else:
        message = "Sequence alphabet is valid. This does not assess biological quality."

    return SequenceValidation(
        valid=valid,
        normalized_sequence=normalized,
        length=len(normalized),
        sha256=digest,
        invalid_symbols=invalid,
        ambiguous_symbols=ambiguous,
        message=message,
    )
