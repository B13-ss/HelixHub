from __future__ import annotations

import re
from collections import Counter

import numpy as np

from app.biophysics import AA_MASS, BLOSUM62, KYTE_DOOLITTLE

AMINO_ACIDS = "ACDEFGHIKLMNPQRSTVWY"
IUPAC_AMINO_ACIDS = frozenset(AMINO_ACIDS + "BXZJUO")
MUTATION_PATTERN = re.compile(r"^([A-Z])([1-9][0-9]*)([A-Z])$")
_PKA_POSITIVE = {"K": 10.5, "R": 12.5, "H": 6.0}
_PKA_NEGATIVE = {"D": 3.9, "E": 4.1, "C": 8.3, "Y": 10.1}
_ALIPHATIC = {"A": 1.0, "V": 2.9, "I": 3.9, "L": 3.9}
_GRANTHAM = {
    "S": (1.42, 9.2, 32),
    "R": (0.65, 10.5, 124),
    "L": (0.0, 4.9, 111),
    "P": (0.39, 8.0, 32.5),
    "T": (0.71, 8.6, 61),
    "A": (0.0, 8.1, 31),
    "V": (0.0, 5.9, 84),
    "G": (0.74, 9.0, 3),
    "I": (0.0, 5.2, 111),
    "F": (0.0, 5.2, 132),
    "Y": (0.2, 6.2, 136),
    "C": (2.75, 5.5, 55),
    "H": (0.58, 10.4, 96),
    "Q": (0.89, 10.5, 85),
    "N": (1.33, 11.6, 56),
    "K": (0.33, 11.3, 119),
    "D": (1.38, 13.0, 54),
    "E": (0.92, 12.3, 83),
    "M": (0.0, 5.7, 105),
    "W": (0.13, 5.4, 170),
}
FEATURE_NAMES = tuple(
    [f"composition_{aa}" for aa in AMINO_ACIDS]
    + [
        "molecular_weight_da",
        "net_charge_ph7",
        "gravy",
        "aromaticity",
        "aliphatic_index",
        "length_aa",
    ]
)
MUTATION_FEATURE_NAMES = tuple(
    [f"delta_{name}" for name in FEATURE_NAMES]
    + ["blosum62", "grantham_distance", "relative_position"]
)


def normalize_sequence(sequence: str) -> str:
    clean = "".join(sequence.split()).upper()
    if not clean:
        raise ValueError("Protein sequence cannot be empty.")
    invalid = sorted(set(clean) - IUPAC_AMINO_ACIDS)
    if invalid:
        raise ValueError(f"Invalid IUPAC amino-acid symbols: {''.join(invalid)}")
    return clean


def sequence_features(sequence: str) -> np.ndarray:
    sequence = normalize_sequence(sequence)
    ambiguous = sorted(set(sequence) - set(AMINO_ACIDS))
    if ambiguous:
        raise ValueError(
            "Training descriptors require canonical amino acids; valid IUPAC ambiguity/"
            f"rare-residue symbols are not featurized: {''.join(ambiguous)}."
        )
    counts = Counter(aa for aa in sequence if aa in AMINO_ACIDS)
    canonical_count = sum(counts.values())
    denominator = max(len(sequence), 1)
    composition = [counts[aa] / denominator for aa in AMINO_ACIDS]
    mw = (
        sum(AA_MASS[aa] * count for aa, count in counts.items())
        - max(canonical_count - 1, 0) * 18.015
    )
    positive = sum(counts[aa] / (1.0 + 10 ** (7.0 - pka)) for aa, pka in _PKA_POSITIVE.items())
    negative = sum(counts[aa] / (1.0 + 10 ** (pka - 7.0)) for aa, pka in _PKA_NEGATIVE.items())
    gravy = sum(KYTE_DOOLITTLE[aa] * count for aa, count in counts.items()) / denominator
    aromaticity = sum(counts[aa] for aa in "FWY") / denominator
    aliphatic_index = (
        100.0 * sum(_ALIPHATIC.get(aa, 0) * counts[aa] for aa in AMINO_ACIDS) / denominator
    )
    return np.asarray(
        composition
        + [mw, positive - negative, gravy, aromaticity, aliphatic_index, float(len(sequence))],
        dtype=np.float64,
    )


def parse_mutation(wt_sequence: str, mutation: str) -> tuple[str, int, str]:
    wt_sequence = normalize_sequence(wt_sequence)
    match = MUTATION_PATTERN.fullmatch(mutation.strip().upper())
    if match is None:
        raise ValueError(f"Invalid mutation '{mutation}'; expected notation such as A12V.")
    wt, position_text, mutant = match.groups()
    position = int(position_text)
    if wt not in AMINO_ACIDS or mutant not in AMINO_ACIDS:
        raise ValueError("Mutation notation must use the standard 20 amino acids.")
    if position > len(wt_sequence):
        raise ValueError(
            f"Mutation position {position} exceeds sequence length {len(wt_sequence)}."
        )
    if wt_sequence[position - 1] != wt:
        raise ValueError(
            f"Wild-type residue at position {position} is {wt_sequence[position - 1]}, not {wt}."
        )
    return wt, position, mutant


def grantham_distance(wildtype: str, mutant: str) -> float:
    """Grantham's composition/polarity/volume Euclidean distance."""
    aa1, aa2 = wildtype.upper(), mutant.upper()
    if aa1 not in AMINO_ACIDS or aa2 not in AMINO_ACIDS:
        raise ValueError("Grantham distance requires standard amino acids.")
    c1, p1, v1 = _GRANTHAM[aa1]
    c2, p2, v2 = _GRANTHAM[aa2]
    distance = np.sqrt(1.833 * (c1 - c2) ** 2 + 0.1018 * (p1 - p2) ** 2 + 0.000399 * (v1 - v2) ** 2)
    return float(round(50.723 * distance))


def mutation_features(wt_sequence: str, mutation: str) -> np.ndarray:
    wt, position, mutant = parse_mutation(wt_sequence, mutation)
    mutant_sequence = normalize_sequence(wt_sequence)
    mutant_sequence = mutant_sequence[: position - 1] + mutant + mutant_sequence[position:]
    delta = sequence_features(mutant_sequence) - sequence_features(wt_sequence)
    extras = np.asarray(
        [BLOSUM62[(wt, mutant)], grantham_distance(wt, mutant), position / len(wt_sequence)],
        dtype=np.float64,
    )
    return np.concatenate((delta, extras))


def featurize_row(row: dict, dataset_kind: str) -> np.ndarray:
    if dataset_kind == "sequence":
        return sequence_features(row["sequence"])
    return mutation_features(row["wt_seq"], row["mutation"])


def feature_names(dataset_kind: str) -> tuple[str, ...]:
    return FEATURE_NAMES if dataset_kind == "sequence" else MUTATION_FEATURE_NAMES
