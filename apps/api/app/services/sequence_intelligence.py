"""Local deterministic sequence intelligence engine (zero-GPU, pure Python).

Clearly separates locally computed biophysical/sequence properties from
externally retrieved database annotations (InterPro / Pfam / UniProt).
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

from app.biophysics import (
    BLOSUM62,
    KYTE_DOOLITTLE,
    blosum62_score,
    compute_biophysics,
    net_charge_at_ph,
)
from app.services.proteins import validate_protein_sequence
from helix.sequence import STANDARD_AA

STANDARD_ALPHABET = sorted(STANDARD_AA)

# Curated local regex motif hints (PROSITE-style). Distinct from InterPro/Pfam calls.
# Max match span across all patterns below: PS00028 -> C.{2,4}C.{12}H.{3,5}H = 25 residues.
LOCAL_MOTIF_PATTERNS: list[dict[str, str]] = [
    {"id": "PS00001", "name": "N-glycosylation site", "pattern": r"(?=(N[^P][ST][^P]))"},
    {"id": "PS00005", "name": "PKC phosphorylation site", "pattern": r"(?=([ST].[RK]))"},
    {"id": "PS00006", "name": "Casein kinase II phosphorylation", "pattern": r"(?=([ST].{2}[DE]))"},
    {"id": "PS00016", "name": "RGD cell attachment motif", "pattern": r"RGD"},
    {"id": "PS00017", "name": "ATP/GTP-binding P-loop (Walker A)", "pattern": r"[AG].{4}GK[ST]"},
    {"id": "PS00028", "name": "C2H2 zinc-finger hint", "pattern": r"C.{2,4}C.{12}H.{3,5}H"},
]

MAX_MOTIF_SPAN = 25
_COMPILED_MOTIFS: list[tuple[str, str, re.Pattern[str]]] = [
    (m["id"], m["name"], re.compile(m["pattern"])) for m in LOCAL_MOTIF_PATTERNS
]

# Precomputed integer BLOSUM62 table for fast exact Needleman-Wunsch alignment.
_B62_CHARS = "ARNDCQEGHILKMFPSTWYV"
_AA_TO_IDX: dict[str, int] = {ch: idx for idx, ch in enumerate(_B62_CHARS)}
_B62_ROW_TABLE: list[list[int]] = [
    [BLOSUM62[(a, b)] for b in _B62_CHARS] for a in _B62_CHARS
]


def amino_acid_composition(sequence: str) -> dict[str, Any]:
    length = len(sequence)
    counts = Counter(sequence)
    return {
        "counts": {aa: counts.get(aa, 0) for aa in STANDARD_ALPHABET},
        "fractions": {
            aa: round(counts.get(aa, 0) / length, 6) if length else 0.0
            for aa in STANDARD_ALPHABET
        },
    }


def shannon_entropy(sequence: str) -> float:
    """Compute Shannon entropy in bits (0.0 for homopolymer, max log2(20) ~ 4.3219)."""
    if not sequence:
        return 0.0
    length = len(sequence)
    counts = Counter(sequence)
    entropy = 0.0
    for count in counts.values():
        p = count / length
        entropy -= p * math.log2(p)
    return round(entropy, 6)


def sliding_window_hydrophobicity(sequence: str, window: int = 9) -> list[dict[str, Any]]:
    if not sequence or window <= 0:
        return []
    w = min(window, len(sequence))
    profile: list[dict[str, Any]] = []
    for start in range(len(sequence) - w + 1):
        sub = sequence[start : start + w]
        mean_kd = sum(KYTE_DOOLITTLE.get(aa, 0.0) for aa in sub) / w
        center = start + (w // 2) + 1
        profile.append({"position": center, "value": round(mean_kd, 4)})
    return profile


def sliding_window_charge(sequence: str, window: int = 11, ph: float = 7.0) -> list[dict[str, Any]]:
    if not sequence or window <= 0:
        return []
    w = min(window, len(sequence))
    profile: list[dict[str, Any]] = []
    for start in range(len(sequence) - w + 1):
        sub = sequence[start : start + w]
        charge = net_charge_at_ph(sub, ph)
        center = start + (w // 2) + 1
        profile.append({"position": center, "value": round(charge, 4)})
    return profile


def find_local_motifs(sequence: str) -> list[dict[str, Any]]:
    hits: list[dict[str, Any]] = []
    for motif_id, motif_name, regex in _COMPILED_MOTIFS:
        for match in regex.finditer(sequence):
            matched_seq = match.group(1) if match.lastindex else match.group(0)
            hits.append({
                "id": motif_id,
                "name": motif_name,
                "start": match.start() + 1,
                "end": match.start() + len(matched_seq),
                "matched": matched_seq,
                "source": "local_regex_scan",
            })
    return sorted(hits, key=lambda h: (h["start"], h["id"]))


def find_local_motifs_around(
    sequence: str,
    position: int,
    margin: int = MAX_MOTIF_SPAN,
) -> list[dict[str, Any]]:
    """Exact local motif scan returning all motifs overlapping 1-based `position`.

    Because every pattern in `LOCAL_MOTIF_PATTERNS` has span <= MAX_MOTIF_SPAN (25),
    a single-residue substitution at `position` can only create or destroy motifs
    that overlap `position` and lie strictly within [position - margin, position + margin].
    """
    n = len(sequence)
    if position < 1 or position > n:
        return []
    scan_left = max(0, position - 1 - margin)
    scan_right = min(n, position + margin)
    sub = sequence[scan_left:scan_right]
    hits: list[dict[str, Any]] = []
    for motif_id, motif_name, regex in _COMPILED_MOTIFS:
        for match in regex.finditer(sub):
            matched_seq = match.group(1) if match.lastindex else match.group(0)
            start_1 = scan_left + match.start() + 1
            end_1 = start_1 + len(matched_seq) - 1
            if start_1 <= position <= end_1:
                hits.append({
                    "id": motif_id,
                    "name": motif_name,
                    "start": start_1,
                    "end": end_1,
                    "matched": matched_seq,
                    "source": "local_regex_scan",
                })
    return sorted(hits, key=lambda h: (h["start"], h["id"]))


def find_low_complexity_regions(
    sequence: str, window: int = 12, entropy_threshold: float = 2.0
) -> list[dict[str, Any]]:
    if len(sequence) < window:
        return []
    regions: list[dict[str, Any]] = []
    current_start: int | None = None
    for start in range(len(sequence) - window + 1):
        ent = shannon_entropy(sequence[start : start + window])
        if ent < entropy_threshold:
            if current_start is None:
                current_start = start
        elif current_start is not None:
            regions.append({
                "start": current_start + 1,
                "end": start + window - 1,
                "min_window_entropy": round(
                    min(
                        shannon_entropy(sequence[i : i + window])
                        for i in range(current_start, start)
                    ),
                    4,
                ),
            })
            current_start = None
    if current_start is not None:
        regions.append({
            "start": current_start + 1,
            "end": len(sequence),
            "min_window_entropy": round(
                min(
                    shannon_entropy(sequence[i : i + window])
                    for i in range(current_start, len(sequence) - window + 1)
                ),
                4,
            ),
        })
    return regions


def needleman_wunsch_align(
    seq_a: str, seq_b: str, gap_penalty: int = -4
) -> dict[str, Any]:
    """Exact global pairwise alignment using BLOSUM62 and linear gap penalty.

    Uses O(m) rolling score rows, a compact 1-byte-per-cell bytearray traceback
    matrix, and precomputed integer BLOSUM62 row lookups to cut memory and
    eliminate per-cell dictionary hashing while preserving exact tie-breaking
    and traceback equivalence with the reference implementation.
    """
    n, m = len(seq_a), len(seq_b)
    if n == 0 or m == 0:
        raise ValueError("Both sequences must be non-empty for alignment.")

    # Guard against accidental huge O(n*m) allocations inside API requests
    if n * m > 4_000_000:
        raise ValueError("Sequences too large for in-memory Needleman-Wunsch (max n*m = 4,000,000).")

    stride = m + 1
    # Compact traceback: 1=diag, 2=up, 3=left (1 byte per cell)
    trace = bytearray((n + 1) * stride)
    for i in range(1, n + 1):
        trace[i * stride] = 2
    trace[1:stride] = bytes([3]) * m

    prev_s = [j * gap_penalty for j in range(stride)]
    curr_s = [0] * stride

    # Pre-encode sequence B indices for fast inner loop lookup
    idx_b = [_AA_TO_IDX[ch] for ch in seq_b]
    b62_rows = _B62_ROW_TABLE
    gp = gap_penalty

    for i in range(1, n + 1):
        row_b62 = b62_rows[_AA_TO_IDX[seq_a[i - 1]]]
        row_offset = i * stride
        curr_val = i * gp
        curr_s[0] = curr_val
        left = curr_val
        diag_prev = prev_s[0]

        for j in range(1, stride):
            up_val = prev_s[j]
            diag = diag_prev + row_b62[idx_b[j - 1]]
            up = up_val + gp
            left_cand = left + gp
            diag_prev = up_val

            if diag >= up and diag >= left_cand:
                left = diag
                trace[row_offset + j] = 1
            elif up >= left_cand:
                left = up
                trace[row_offset + j] = 2
            else:
                left = left_cand
                trace[row_offset + j] = 3
            curr_s[j] = left

        prev_s, curr_s = curr_s, prev_s

    aln_a: list[str] = []
    aln_b: list[str] = []
    i, j = n, m
    while i > 0 or j > 0:
        move = trace[i * stride + j]
        if move == 1:
            aln_a.append(seq_a[i - 1])
            aln_b.append(seq_b[j - 1])
            i -= 1
            j -= 1
        elif move == 2:
            aln_a.append(seq_a[i - 1])
            aln_b.append("-")
            i -= 1
        else:
            aln_a.append("-")
            aln_b.append(seq_b[j - 1])
            j -= 1

    aln_a_str = "".join(reversed(aln_a))
    aln_b_str = "".join(reversed(aln_b))
    aln_len = len(aln_a_str)
    identical = sum(1 for a, b in zip(aln_a_str, aln_b_str) if a == b and a != "-")
    similar = sum(
        1 for a, b in zip(aln_a_str, aln_b_str)
        if a != "-" and b != "-" and blosum62_score(a, b) > 0
    )
    aligned_pairs = sum(1 for a, b in zip(aln_a_str, aln_b_str) if a != "-" and b != "-")
    coverage = aligned_pairs / max(n, m)

    return {
        "alignment_score": prev_s[m],
        "alignment_length": aln_len,
        "identical_positions": identical,
        "similar_positions": similar,
        "identity_pct": round(100.0 * identical / aln_len, 2),
        "similarity_pct": round(100.0 * similar / aln_len, 2),
        "coverage_pct": round(100.0 * coverage, 2),
        "aligned_a": aln_a_str,
        "aligned_b": aln_b_str,
        "method": "needleman_wunsch_blosum62_linear_gap",
    }


def analyze_sequence_intelligence(sequence: str, window: int = 9) -> dict[str, Any]:
    val = validate_protein_sequence(sequence)
    if not val["valid"]:
        raise ValueError("Invalid protein sequence: " + val["message"])
    clean = val["normalized_sequence"]
    return {
        "sequence_sha256": val["sha256"],
        "length": len(clean),
        "source": "local_deterministic_computation",
        "biophysics": compute_biophysics(clean),
        "composition": amino_acid_composition(clean),
        "shannon_entropy_bits": shannon_entropy(clean),
        "low_complexity_regions": find_low_complexity_regions(clean),
        "hydrophobicity_profile": sliding_window_hydrophobicity(clean, window=window),
        "charge_profile": sliding_window_charge(clean, window=max(window, 11)),
        "motifs": find_local_motifs(clean),
        "external_annotations": {
            "interpro": {"available": False, "reason": "No remote InterPro call executed in local mode."},
            "pfam": {"available": False, "reason": "No remote Pfam/HMMER call executed in local mode."},
        },
    }
