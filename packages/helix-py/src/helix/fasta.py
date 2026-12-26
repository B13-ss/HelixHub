from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from .sequence import normalize_protein_sequence


class FastaFormatError(ValueError):
    """Raised when FASTA input is malformed."""


@dataclass(frozen=True)
class FastaRecord:
    id: str
    description: str
    sequence: str

    @property
    def length(self) -> int:
        return len(self.sequence)


def parse_fasta(text: str) -> list[FastaRecord]:
    """Parse FASTA text into records; supports multiline sequences."""
    records: list[FastaRecord] = []
    header: str | None = None
    chunks: list[str] = []

    def flush() -> None:
        if header is None:
            return
        description = header.strip()
        if not description:
            raise FastaFormatError("FASTA header cannot be empty")
        sequence = normalize_protein_sequence("".join(chunks))
        if not sequence:
            raise FastaFormatError(f"FASTA record '{description}' has no sequence")
        identifier = description.split(maxsplit=1)[0]
        records.append(FastaRecord(identifier, description, sequence))

    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith(">"):
            flush()
            header = line[1:]
            chunks = []
        else:
            if header is None:
                raise FastaFormatError(f"Sequence data before first FASTA header (line {line_number})")
            chunks.append(line)
    flush()
    if not records:
        raise FastaFormatError("No FASTA records found")
    return records


def read_fasta(path: str | Path) -> list[FastaRecord]:
    return parse_fasta(Path(path).read_text(encoding="utf-8"))


def write_fasta(records: Iterable[FastaRecord], line_width: int = 80) -> str:
    if line_width < 1:
        raise ValueError("line_width must be positive")
    output: list[str] = []
    for record in records:
        output.append(f">{record.description or record.id}")
        output.extend(record.sequence[i:i + line_width] for i in range(0, len(record.sequence), line_width))
    return "\n".join(output) + ("\n" if output else "")
