"""Deterministic, zero-GPU protein biophysics calculator.

All metrics are exact analytical calculations derived from the primary amino-acid
sequence using standard published physicochemical scales (average residue masses,
Kyte-Doolittle hydropathy, EMBOSS pKa values for pI bisection, and Chou-Fasman
normalized secondary-structure propensities).
"""

from __future__ import annotations

WATER_MASS = 18.01528

# Average amino-acid residue masses (Da)
AA_MASS: dict[str, float] = {
    "A": 71.0788, "R": 156.1875, "N": 114.1038, "D": 115.0886, "C": 103.1388,
    "E": 129.1155, "Q": 128.1307, "G": 57.0519, "H": 137.1411, "I": 113.1594,
    "L": 113.1594, "K": 128.1741, "M": 131.1926, "F": 147.1766, "P": 97.1167,
    "S": 87.0782, "T": 101.1051, "W": 186.2132, "Y": 163.1760, "V": 99.1326,
}

# Kyte-Doolittle hydropathy scale
KYTE_DOOLITTLE: dict[str, float] = {
    "I": 4.5, "V": 4.2, "L": 3.8, "F": 2.8, "C": 2.5, "M": 1.9, "A": 1.8,
    "G": -0.4, "T": -0.7, "S": -0.8, "W": -0.9, "Y": -1.3, "P": -1.6,
    "H": -3.2, "E": -3.5, "Q": -3.5, "D": -3.5, "N": -3.5, "K": -3.9, "R": -4.5,
}

# Approximate side-chain / terminal pKa values (EMBOSS-style)
PKA_NTERM = 8.6
PKA_CTERM = 3.6
PKA_POS = {"K": 10.8, "R": 12.5, "H": 6.5}
PKA_NEG = {"D": 3.9, "E": 4.1, "C": 8.5, "Y": 10.1}

# Residue polarity / volume classes for mutation deltas
POLARITY: dict[str, str] = {
    "A": "nonpolar", "V": "nonpolar", "I": "nonpolar", "L": "nonpolar",
    "M": "nonpolar", "F": "nonpolar", "W": "nonpolar", "P": "nonpolar",
    "G": "nonpolar", "S": "polar", "T": "polar", "C": "polar",
    "Y": "polar", "N": "polar", "Q": "polar",
    "D": "acidic", "E": "acidic", "K": "basic", "R": "basic", "H": "basic",
}

VOLUME_CLASS: dict[str, str] = {
    "G": "tiny", "A": "tiny", "S": "tiny", "C": "tiny",
    "P": "small", "T": "small", "D": "small", "N": "small", "V": "small",
    "E": "medium", "Q": "medium", "H": "medium", "I": "medium", "L": "medium", "M": "medium",
    "K": "large", "R": "large", "F": "large", "Y": "large", "W": "large",
}

# Chou-Fasman residue sets for simple secondary-structure propensity fractions
HELIX_FAVORING = frozenset("EALMQKRH")
SHEET_FAVORING = frozenset("VIYCWFT")
TURN_FAVORING = frozenset("NGPSD")
AROMATIC = frozenset("FWY")


def net_charge_at_ph(sequence: str, ph: float) -> float:
    """Compute net electrostatic charge of a protein sequence at a given pH."""
    charge = 1.0 / (1.0 + 10.0 ** (ph - PKA_NTERM))
    charge -= 1.0 / (1.0 + 10.0 ** (PKA_CTERM - ph))
    for aa in sequence:
        if aa in PKA_POS:
            charge += 1.0 / (1.0 + 10.0 ** (ph - PKA_POS[aa]))
        elif aa in PKA_NEG:
            charge -= 1.0 / (1.0 + 10.0 ** (PKA_NEG[aa] - ph))
    return charge


def compute_isoelectric_point(sequence: str) -> float:
    """Solve net_charge(pH) = 0 via bisection over [0.0, 14.0]."""
    lo, hi = 0.0, 14.0
    for _ in range(40):
        mid = (lo + hi) / 2.0
        if net_charge_at_ph(sequence, mid) > 0:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2.0, 2)


def compute_biophysics(sequence: str) -> dict:
    """Compute deterministic biophysical descriptors for a normalized protein sequence."""
    seq = "".join(sequence.split()).upper()
    std_residues = [aa for aa in seq if aa in AA_MASS]
    n = len(std_residues)
    if n == 0:
        return {
            "length": len(seq),
            "standard_residue_count": 0,
            "molecular_weight_da": 0.0,
            "isoelectric_point": 7.0,
            "net_charge_ph7": 0.0,
            "gravy": 0.0,
            "aromaticity": 0.0,
            "helix_fraction": 0.0,
            "sheet_fraction": 0.0,
            "turn_fraction": 0.0,
            "source": "deterministic_biophysics_v1",
        }

    mw = sum(AA_MASS[aa] for aa in std_residues) + WATER_MASS
    gravy = sum(KYTE_DOOLITTLE[aa] for aa in std_residues) / n
    aromaticity = sum(1 for aa in std_residues if aa in AROMATIC) / n
    helix_frac = sum(1 for aa in std_residues if aa in HELIX_FAVORING) / n
    sheet_frac = sum(1 for aa in std_residues if aa in SHEET_FAVORING) / n
    turn_frac = sum(1 for aa in std_residues if aa in TURN_FAVORING) / n

    return {
        "length": len(seq),
        "standard_residue_count": n,
        "molecular_weight_da": round(mw, 2),
        "isoelectric_point": compute_isoelectric_point(std_residues),
        "net_charge_ph7": round(net_charge_at_ph(std_residues, 7.0), 2),
        "gravy": round(gravy, 4),
        "aromaticity": round(aromaticity, 4),
        "helix_fraction": round(helix_frac, 4),
        "sheet_fraction": round(sheet_frac, 4),
        "turn_fraction": round(turn_frac, 4),
        "source": "deterministic_biophysics_v1",
    }


def compute_mutation_deltas(sequence: str, mutations: list[dict]) -> list[dict]:
    """Compute exact residue-level physicochemical deltas for each staged point mutation."""
    seq = "".join(sequence.split()).upper()
    deltas: list[dict] = []
    for mut in mutations:
        pos = int(mut["position"])
        wt = str(mut["wildtype"]).upper()
        mt = str(mut["mutant"]).upper()
        d_mw = round(AA_MASS[mt] - AA_MASS[wt], 2)
        d_hydro = round(KYTE_DOOLITTLE[mt] - KYTE_DOOLITTLE[wt], 2)
        d_charge = round(
            net_charge_at_ph(mt, 7.0) - net_charge_at_ph(wt, 7.0), 2
        )
        wt_pol, mt_pol = POLARITY[wt], POLARITY[mt]
        wt_vol, mt_vol = VOLUME_CLASS[wt], VOLUME_CLASS[mt]
        notes: list[str] = []
        if wt_pol != mt_pol:
            notes.append(f"polarity shift ({wt_pol} -> {mt_pol})")
        if wt_vol != mt_vol:
            notes.append(f"volume shift ({wt_vol} -> {mt_vol})")
        if abs(d_hydro) >= 3.0:
            notes.append("large hydropathy change")
        if mt == "P":
            notes.append("proline backbone rigidity")
        if mt == "G":
            notes.append("glycine backbone flexibility")

        deltas.append({
            "position": pos,
            "wildtype": wt,
            "mutant": mt,
            "label": f"{wt}{pos}{mt}",
            "delta_mw_da": d_mw,
            "delta_hydropathy": d_hydro,
            "delta_charge_ph7": d_charge,
            "polarity_change": f"{wt_pol} -> {mt_pol}",
            "volume_class_change": f"{wt_vol} -> {mt_vol}",
            "blosum62_score": blosum62_score(wt, mt),
            "note": "; ".join(notes) if notes else "conservative substitution",
        })
    return deltas


# Symmetric BLOSUM62 substitution matrix (standard 20 amino acids)
_B62_ORDER = "ARNDCQEGHILKMFPSTWYV"
_B62_ROWS = [
    [ 4,-1,-2,-2, 0,-1,-1, 0,-2,-1,-1,-1,-1,-2,-1, 1, 0,-3,-2, 0],
    [-1, 5, 0,-2,-3, 1, 0,-2, 0,-3,-2, 2,-1,-3,-2,-1,-1,-3,-2,-3],
    [-2, 0, 6, 1,-3, 0, 0, 0, 1,-3,-3, 0,-2,-3,-2, 1, 0,-4,-2,-3],
    [-2,-2, 1, 6,-3, 0, 2,-1,-1,-3,-4,-1,-3,-3,-1, 0,-1,-4,-3,-3],
    [ 0,-3,-3,-3, 9,-3,-4,-3,-3,-1,-1,-3,-1,-2,-3,-1,-1,-2,-2,-1],
    [-1, 1, 0, 0,-3, 5, 2,-2, 0,-3,-2, 1, 0,-3,-1, 0,-1,-2,-1,-2],
    [-1, 0, 0, 2,-4, 2, 5,-2, 0,-3,-3, 1,-2,-3,-1, 0,-1,-3,-2,-2],
    [ 0,-2, 0,-1,-3,-2,-2, 6,-2,-4,-4,-2,-3,-3,-2, 0,-2,-2,-3,-3],
    [-2, 0, 1,-1,-3, 0, 0,-2, 8,-3,-3,-1,-2,-1,-2,-1,-2,-2, 2,-3],
    [-1,-3,-3,-3,-1,-3,-3,-4,-3, 4, 2,-3, 1, 0,-3,-2,-1,-3,-1, 3],
    [-1,-2,-3,-4,-1,-2,-3,-4,-3, 2, 4,-2, 2, 0,-3,-2,-1,-2,-1, 1],
    [-1, 2, 0,-1,-3, 1, 1,-2,-1,-3,-2, 5,-1,-3,-1, 0,-1,-3,-2,-2],
    [-1,-1,-2,-3,-1, 0,-2,-3,-2, 1, 2,-1, 5, 0,-2,-1,-1,-1,-1, 1],
    [-2,-3,-3,-3,-2,-3,-3,-3,-1, 0, 0,-3, 0, 6,-4,-2,-2, 1, 3,-1],
    [-1,-2,-2,-1,-3,-1,-1,-2,-2,-3,-3,-1,-2,-4, 7,-1,-1,-4,-3,-2],
    [ 1,-1, 1, 0,-1, 0, 0, 0,-1,-2,-2, 0,-1,-2,-1, 4, 1,-3,-2,-2],
    [ 0,-1, 0,-1,-1,-1,-1,-2,-2,-1,-1,-1,-1,-2,-1, 1, 5,-2,-2, 0],
    [-3,-3,-4,-4,-2,-2,-3,-2,-2,-3,-2,-3,-1, 1,-4,-3,-2,11, 2,-3],
    [-2,-2,-2,-3,-2,-1,-2,-3, 2,-1,-1,-2,-1, 3,-3,-2,-2, 2, 7,-1],
    [ 0,-3,-3,-3,-1,-2,-2,-3,-3, 3, 1,-2, 1,-1,-2,-2, 0,-3,-1, 4],
]
BLOSUM62: dict[tuple[str, str], int] = {
    (_B62_ORDER[i], _B62_ORDER[j]): _B62_ROWS[i][j]
    for i in range(len(_B62_ORDER))
    for j in range(len(_B62_ORDER))
}


def blosum62_score(wt: str, mt: str) -> int:
    return BLOSUM62[(wt.upper(), mt.upper())]
