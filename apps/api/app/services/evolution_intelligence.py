"""Local deterministic evolution & MSA conservation engine (pure Python).

Computes per-column Shannon entropy, conservation scores, gap fractions, and
consensus residues from A3M or aligned FASTA inputs. Lowercase characters in A3M
represent insertions relative to the query and are excluded from aligned columns.
"""

from __future__ import annotations

import math
from collections import Counter
from typing import Any


def parse_a3m_alignment(alignment_text: str) -> list[tuple[str, str]]:
    """Parse A3M/FASTA alignment into (header, match_state_sequence) pairs."""
    records: list[tuple[str, str]] = []
    header: str | None = None
    chunks: list[str] = []

    for raw in alignment_text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith(">"):
            if header is not None:
                seq = "".join(ch for ch in "".join(chunks) if not ch.islower())
                records.append((header, seq.upper()))
            header = line[1:].strip() or f"seq_{len(records) + 1}"
            chunks = []
        else:
            chunks.append(line)

    if header is not None:
        seq = "".join(ch for ch in "".join(chunks) if not ch.islower())
        records.append((header, seq.upper()))

    if not records:
        raise ValueError("No FASTA/A3M alignment records found.")

    query_len = len(records[0][1])
    if query_len == 0:
        raise ValueError("Query alignment sequence is empty.")

    aligned = [(h, s) for h, s in records if len(s) == query_len]
    if not aligned:
        raise ValueError("No aligned rows match the query length.")
    return aligned


def analyze_msa_conservation(
    alignment_text: str,
    target_positions: list[int] | None = None,
) -> dict[str, Any]:
    """Compute column-wise conservation metrics across an A3M/FASTA alignment."""
    records = parse_a3m_alignment(alignment_text)
    depth = len(records)
    query_seq = records[0][1]
    length = len(query_seq)
    max_entropy = math.log2(20)

    columns: list[dict[str, Any]] = []
    for idx in range(length):
        col = [seq[idx] for _, seq in records]
        gaps = sum(1 for ch in col if ch in ("-", "."))
        non_gap = [ch for ch in col if ch not in ("-", ".")]
        gap_fraction = gaps / depth

        if non_gap:
            counts = Counter(non_gap)
            consensus, top_count = counts.most_common(1)[0]
            total = len(non_gap)
            ent = -sum((c / total) * math.log2(c / total) for c in counts.values())
            conservation = max(0.0, min(1.0, 1.0 - (ent / max_entropy)))
            wt_freq = counts.get(query_seq[idx], 0) / total
        else:
            consensus = "-"
            ent = max_entropy
            conservation = 0.0
            wt_freq = 0.0

        columns.append({
            "position": idx + 1,
            "query_aa": query_seq[idx],
            "consensus_aa": consensus,
            "gap_fraction": round(gap_fraction, 4),
            "shannon_entropy_bits": round(ent, 4),
            "conservation_score": round(conservation, 4),
            "query_aa_frequency": round(wt_freq, 4),
            "amino_acid_counts": dict(Counter(non_gap).most_common(5)),
        })

    selected = columns
    if target_positions:
        pos_set = set(target_positions)
        selected = [c for c in columns if c["position"] in pos_set]

    mean_conservation = round(sum(c["conservation_score"] for c in columns) / length, 4)
    return {
        "source": "local_msa_conservation",
        "alignment_depth": depth,
        "query_length": length,
        "mean_conservation_score": mean_conservation,
        "columns": selected,
    }
