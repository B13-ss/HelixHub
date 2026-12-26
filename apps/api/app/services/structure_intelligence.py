"""Local deterministic protein structure analysis engine.

Features:
- PDB (`ATOM`) and mmCIF (`_atom_site`) CA atom parsing.
- Explicit separation of AlphaFold/predicted `pLDDT` vs. experimental X-ray B-factors.
- Chain-aware `intra_chain` vs. `inter_chain` CA-CA contact analysis.
- Optional SciPy `cKDTree` spatial neighbor acceleration with exact pure-Python fallback.
- Reusable `StructureIndex` for O(log N + k) multi-mutation neighborhood queries.
- Exact rigid-body Kabsch superposition RMSD (3x3 symmetric Jacobi, zero numpy).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

try:
    import numpy as _np
    from scipy.spatial import cKDTree as _cKDTree

    _HAS_CKDTREE = True
except ImportError:  # pragma: no cover - optional acceleration
    _np = None  # type: ignore[assignment]
    _cKDTree = None  # type: ignore[assignment]
    _HAS_CKDTREE = False

THREE_TO_ONE: dict[str, str] = {
    "ALA": "A", "ARG": "R", "ASN": "N", "ASP": "D", "CYS": "C",
    "GLN": "Q", "GLU": "E", "GLY": "G", "HIS": "H", "ILE": "I",
    "LEU": "L", "LYS": "K", "MET": "M", "PHE": "F", "PRO": "P",
    "SER": "S", "THR": "T", "TRP": "W", "TYR": "Y", "VAL": "V",
    "MSE": "M", "SEC": "U", "PYL": "O",
}


def detect_structure_format(text: str) -> str:
    stripped = text.lstrip()
    if stripped.startswith("data_") or "_atom_site." in text:
        return "mmcif"
    return "pdb"


def detect_bfactor_mode(text: str, requested_mode: str = "auto") -> str:
    if requested_mode in ("plddt", "experimental_bfactor"):
        return requested_mode
    header_sample = "\n".join(text.splitlines()[:40]).upper()
    markers = ("ALPHAFOLD", "AF-", "ESMFOLD", "COLABFOLD", "PLDDT", "BOLTZ")
    if any(m in header_sample for m in markers):
        return "plddt"
    return "experimental_bfactor"


def parse_pdb_ca_atoms(pdb_text: str) -> list[dict[str, Any]]:
    """Extract CA atoms from standard PDB ATOM records."""
    atoms: list[dict[str, Any]] = []
    for line in pdb_text.splitlines():
        if not line.startswith("ATOM  "):
            continue
        if line[12:16].strip() != "CA":
            continue
        altloc = line[16:17].strip()
        if altloc and altloc not in ("A", "1"):
            continue
        res_name = line[17:20].strip().upper()
        chain_id = line[21:22].strip() or "A"
        try:
            res_seq = int(line[22:26].strip())
            x = float(line[30:38].strip())
            y = float(line[38:46].strip())
            z = float(line[46:54].strip())
            bfactor = float(line[60:66].strip()) if len(line) >= 66 and line[60:66].strip() else 0.0
        except ValueError:
            continue
        atoms.append({
            "chain": chain_id,
            "res_seq": res_seq,
            "res_name": res_name,
            "res_one": THREE_TO_ONE.get(res_name, "X"),
            "x": x,
            "y": y,
            "z": z,
            "bfactor": round(bfactor, 2),
        })
    return atoms


def parse_mmcif_ca_atoms(mmcif_text: str) -> list[dict[str, Any]]:
    """Extract CA atoms from mmCIF `_atom_site.` loop records (pure Python)."""
    lines = mmcif_text.splitlines()
    columns: list[str] = []
    in_atom_loop = False
    atoms: list[dict[str, Any]] = []

    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#"):
            if in_atom_loop and atoms:
                break
            continue
        if line == "loop_":
            columns = []
            in_atom_loop = False
            continue
        if line.startswith("_atom_site."):
            in_atom_loop = True
            columns.append(line.split(".", 1)[1].strip())
            continue
        if in_atom_loop and columns:
            if line.startswith("_"):
                break
            parts = line.split()
            if len(parts) < len(columns):
                continue
            row = dict(zip(columns, parts))
            if row.get("group_PDB", "ATOM") != "ATOM":
                continue
            if row.get("label_atom_id", row.get("auth_atom_id")) != "CA":
                continue
            alt = row.get("label_alt_id", ".")
            if alt not in (".", "?", "A", "1"):
                continue
            res_name = row.get("label_comp_id", row.get("auth_comp_id", "UNK")).upper()
            chain_id = row.get("auth_asym_id", row.get("label_asym_id", "A"))
            try:
                res_seq = int(row.get("auth_seq_id", row.get("label_seq_id", "0")))
                x = float(row["Cartn_x"])
                y = float(row["Cartn_y"])
                z = float(row["Cartn_z"])
                bfactor = float(row.get("B_iso_or_equiv", "0.0"))
            except (KeyError, ValueError):
                continue
            atoms.append({
                "chain": chain_id,
                "res_seq": res_seq,
                "res_name": res_name,
                "res_one": THREE_TO_ONE.get(res_name, "X"),
                "x": x,
                "y": y,
                "z": z,
                "bfactor": round(bfactor, 2),
            })
    return atoms


def parse_structure_ca_atoms(structure_text: str, fmt: str = "auto") -> tuple[str, list[dict[str, Any]]]:
    resolved = detect_structure_format(structure_text) if fmt == "auto" else fmt.lower()
    if resolved == "mmcif":
        return "mmcif", parse_mmcif_ca_atoms(structure_text)
    return "pdb", parse_pdb_ca_atoms(structure_text)


def extract_chain_sequence(ca_atoms: list[dict[str, Any]], chain_id: str | None = None) -> tuple[str, str, list[dict[str, Any]]]:
    if not ca_atoms:
        raise ValueError("No CA atoms available.")
    target_chain = chain_id or ca_atoms[0]["chain"]
    chain_atoms = [a for a in ca_atoms if a["chain"] == target_chain]
    if not chain_atoms:
        available = sorted({a["chain"] for a in ca_atoms})
        raise ValueError(f"Chain '{target_chain}' not found. Available chains: {available}")
    seq = "".join(a.get("res_one", THREE_TO_ONE.get(a["res_name"], "X")) for a in chain_atoms)
    return target_chain, seq, chain_atoms


def _euclid(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)


def _compute_quality_distribution(vals: list[float], resolved_bfactor_mode: str) -> dict[str, Any]:
    n = len(vals)
    sorted_vals = sorted(vals)
    median = (
        sorted_vals[n // 2]
        if n % 2 == 1
        else 0.5 * (sorted_vals[n // 2 - 1] + sorted_vals[n // 2])
    )
    if resolved_bfactor_mode == "plddt":
        very_high = sum(1 for s in vals if s >= 90.0)
        confident = sum(1 for s in vals if 70.0 <= s < 90.0)
        low = sum(1 for s in vals if 50.0 <= s < 70.0)
        very_low = sum(1 for s in vals if s < 50.0)
        return {
            "metric_type": "plddt",
            "mean_plddt": round(sum(vals) / n, 2),
            "median_plddt": round(median, 2),
            "fraction_very_high_ge_90": round(very_high / n, 4),
            "fraction_confident_70_90": round(confident / n, 4),
            "fraction_low_50_70": round(low / n, 4),
            "fraction_very_low_lt_50": round(very_low / n, 4),
        }
    return {
        "metric_type": "experimental_bfactor",
        "confidence_note": "Experimental crystallographic B-factors reflect atomic displacement/flexibility, NOT AlphaFold pLDDT confidence.",
        "mean_bfactor": round(sum(vals) / n, 2),
        "median_bfactor": round(median, 2),
        "min_bfactor": round(sorted_vals[0], 2),
        "max_bfactor": round(sorted_vals[-1], 2),
    }


@dataclass
class StructureIndex:
    """Reusable parsed structure & spatial index for fast repeated residue queries."""

    format: str
    chains: list[str]
    ca_atoms: list[dict[str, Any]]
    coords: list[tuple[float, float, float]]
    quality_distribution: dict[str, Any]
    atom_lookup: dict[tuple[str, int], int]
    tree: Any = None  # optional scipy.spatial.cKDTree

    def query_residue_context(
        self,
        focus_residue: int,
        focus_chain: str | None = None,
        contact_cutoff_angstrom: float = 8.0,
    ) -> dict[str, Any] | None:
        """Query exact CA neighborhood around a residue in O(log N + k) when cKDTree is available."""
        target_chain = focus_chain or self.chains[0]
        target_idx = self.atom_lookup.get((target_chain, focus_residue))
        if target_idx is None:
            return None
        target = self.ca_atoms[target_idx]
        t_coord = self.coords[target_idx]

        if self.tree is not None:
            candidate_indices = sorted(self.tree.query_ball_point(t_coord, r=contact_cutoff_angstrom))
        else:
            candidate_indices = range(len(self.ca_atoms))

        neighbors: list[dict[str, Any]] = []
        for idx in candidate_indices:
            if idx == target_idx:
                continue
            atom = self.ca_atoms[idx]
            if atom["res_seq"] == target["res_seq"] and atom["chain"] == target["chain"]:
                continue
            d = _euclid(t_coord, self.coords[idx])
            if d <= contact_cutoff_angstrom:
                neighbors.append({
                    "res_seq": atom["res_seq"],
                    "res_name": atom["res_name"],
                    "chain": atom["chain"],
                    "same_chain": atom["chain"] == target["chain"],
                    "distance_angstrom": round(d, 3),
                })

        neighbors.sort(key=lambda x: x["distance_angstrom"])
        return {
            "residue": target,
            "neighbor_count": len(neighbors),
            "intra_chain_neighbors": sum(1 for nb in neighbors if nb["same_chain"]),
            "inter_chain_neighbors": sum(1 for nb in neighbors if not nb["same_chain"]),
            "neighbors": neighbors[:20],
        }


def build_structure_index(
    pdb_text: str,
    *,
    bfactor_mode: str = "auto",
    structure_format: str = "auto",
) -> StructureIndex:
    """Parse structure text once and build an optional SciPy cKDTree spatial index."""
    resolved_fmt, ca_atoms = parse_structure_ca_atoms(pdb_text, fmt=structure_format)
    if not ca_atoms:
        raise ValueError(f"No CA ATOM records found in {resolved_fmt.upper()} input.")

    resolved_bfactor_mode = detect_bfactor_mode(pdb_text, requested_mode=bfactor_mode)
    chains = sorted({a["chain"] for a in ca_atoms})
    vals = [a["bfactor"] for a in ca_atoms]
    quality_summary = _compute_quality_distribution(vals, resolved_bfactor_mode)
    coords = [(a["x"], a["y"], a["z"]) for a in ca_atoms]

    # Preserve first-occurrence lookup semantics matching `next(...)`.
    atom_lookup: dict[tuple[str, int], int] = {}
    for idx, atom in enumerate(ca_atoms):
        key = (atom["chain"], atom["res_seq"])
        if key not in atom_lookup:
            atom_lookup[key] = idx

    tree = None
    if _HAS_CKDTREE and len(coords) >= 1:
        tree = _cKDTree(_np.asarray(coords, dtype=_np.float64))

    return StructureIndex(
        format=resolved_fmt,
        chains=chains,
        ca_atoms=ca_atoms,
        coords=coords,
        quality_distribution=quality_summary,
        atom_lookup=atom_lookup,
        tree=tree,
    )


def _compute_contacts_ckdtree(
    index: StructureIndex,
    contact_cutoff_angstrom: float,
    min_seq_separation: int,
) -> tuple[int, int, list[dict[str, Any]], list[dict[str, Any]]]:
    """Compute exact chain-aware contacts using SciPy cKDTree `query_pairs`."""
    pairs = index.tree.query_pairs(r=contact_cutoff_angstrom, output_type="ndarray")
    intra_count = 0
    inter_count = 0
    intra_pairs: list[dict[str, Any]] = []
    inter_pairs: list[dict[str, Any]] = []

    if len(pairs) == 0:
        return 0, 0, intra_pairs, inter_pairs

    # Preserve deterministic (i, j) lexicographic order matching reference loops.
    # query_pairs returns i < j; sort by (i, j) only when emitting samples/exact order.
    order = _np.lexsort((pairs[:, 1], pairs[:, 0]))
    sorted_pairs = pairs[order]

    coords_arr = index.tree.data
    diffs = coords_arr[sorted_pairs[:, 0]] - coords_arr[sorted_pairs[:, 1]]
    dists = _np.sqrt(_np.sum(diffs * diffs, axis=1))

    ca_atoms = index.ca_atoms
    for k in range(len(sorted_pairs)):
        i = int(sorted_pairs[k, 0])
        j = int(sorted_pairs[k, 1])
        ai = ca_atoms[i]
        aj = ca_atoms[j]
        same_chain = ai["chain"] == aj["chain"]
        if same_chain and abs(aj["res_seq"] - ai["res_seq"]) < min_seq_separation:
            continue
        d = float(dists[k])
        if d <= contact_cutoff_angstrom:
            if same_chain:
                intra_count += 1
                if len(intra_pairs) < 500:
                    intra_pairs.append({
                        "chain": ai["chain"],
                        "res_a": ai["res_seq"],
                        "res_b": aj["res_seq"],
                        "distance_angstrom": round(d, 3),
                    })
            else:
                inter_count += 1
                if len(inter_pairs) < 500:
                    inter_pairs.append({
                        "chain_a": ai["chain"],
                        "res_a": ai["res_seq"],
                        "chain_b": aj["chain"],
                        "res_b": aj["res_seq"],
                        "distance_angstrom": round(d, 3),
                    })

    return intra_count, inter_count, intra_pairs, inter_pairs


def _compute_contacts_bruteforce(
    index: StructureIndex,
    contact_cutoff_angstrom: float,
    min_seq_separation: int,
) -> tuple[int, int, list[dict[str, Any]], list[dict[str, Any]]]:
    """Pure-Python fallback for chain-aware contacts when SciPy is unavailable."""
    ca_atoms = index.ca_atoms
    coords = index.coords
    n = len(ca_atoms)
    intra_count = 0
    inter_count = 0
    intra_pairs: list[dict[str, Any]] = []
    inter_pairs: list[dict[str, Any]] = []

    for i in range(n):
        ai = ca_atoms[i]
        ci = coords[i]
        chain_i = ai["chain"]
        res_i = ai["res_seq"]
        for j in range(i + 1, n):
            aj = ca_atoms[j]
            same_chain = chain_i == aj["chain"]
            if same_chain and abs(aj["res_seq"] - res_i) < min_seq_separation:
                continue
            d = _euclid(ci, coords[j])
            if d <= contact_cutoff_angstrom:
                if same_chain:
                    intra_count += 1
                    if len(intra_pairs) < 500:
                        intra_pairs.append({
                            "chain": chain_i,
                            "res_a": res_i,
                            "res_b": aj["res_seq"],
                            "distance_angstrom": round(d, 3),
                        })
                else:
                    inter_count += 1
                    if len(inter_pairs) < 500:
                        inter_pairs.append({
                            "chain_a": chain_i,
                            "res_a": res_i,
                            "chain_b": aj["chain"],
                            "res_b": aj["res_seq"],
                            "distance_angstrom": round(d, 3),
                        })

    return intra_count, inter_count, intra_pairs, inter_pairs


def inspect_pdb_structure(
    pdb_text: str,
    contact_cutoff_angstrom: float = 8.0,
    min_seq_separation: int = 6,
    focus_residue: int | None = None,
    focus_chain: str | None = None,
    bfactor_mode: str = "auto",
    structure_format: str = "auto",
) -> dict[str, Any]:
    index = build_structure_index(
        pdb_text,
        bfactor_mode=bfactor_mode,
        structure_format=structure_format,
    )
    if index.tree is not None:
        intra_count, inter_count, intra_pairs, inter_pairs = _compute_contacts_ckdtree(
            index, contact_cutoff_angstrom, min_seq_separation
        )
    else:
        intra_count, inter_count, intra_pairs, inter_pairs = _compute_contacts_bruteforce(
            index, contact_cutoff_angstrom, min_seq_separation
        )

    residue_context = None
    if focus_residue is not None:
        residue_context = index.query_residue_context(
            focus_residue=focus_residue,
            focus_chain=focus_chain,
            contact_cutoff_angstrom=contact_cutoff_angstrom,
        )

    return {
        "source": f"local_{index.format}_analysis",
        "format": index.format,
        "chains": index.chains,
        "ca_residue_count": len(index.ca_atoms),
        "quality_distribution": index.quality_distribution,
        "contacts": {
            "cutoff_angstrom": contact_cutoff_angstrom,
            "min_seq_separation": min_seq_separation,
            "intra_chain_contact_count": intra_count,
            "inter_chain_contact_count": inter_count,
            "sample_intra_chain_contacts": intra_pairs,
            "sample_inter_chain_contacts": inter_pairs,
        },
        "focus_residue_context": residue_context,
    }


def _mat3_mul(A: list[list[float]], B: list[list[float]]) -> list[list[float]]:
    return [
        [sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)]
        for i in range(3)
    ]


def _mat3_transpose(A: list[list[float]]) -> list[list[float]]:
    return [[A[j][i] for j in range(3)] for i in range(3)]


def _mat3_det(A: list[list[float]]) -> float:
    return (
        A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1])
        - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
        + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0])
    )


def _jacobi_eig_3x3(S: list[list[float]], max_iter: int = 50) -> tuple[list[float], list[list[float]]]:
    A = [row[:] for row in S]
    V = [[1.0 if i == j else 0.0 for j in range(3)] for i in range(3)]
    for _ in range(max_iter):
        p, q, max_val = 0, 1, abs(A[0][1])
        if abs(A[0][2]) > max_val:
            p, q, max_val = 0, 2, abs(A[0][2])
        if abs(A[1][2]) > max_val:
            p, q, max_val = 1, 2, abs(A[1][2])
        if max_val < 1e-12:
            break
        diff = A[q][q] - A[p][p]
        theta = math.pi / 4.0 if abs(diff) < 1e-15 else 0.5 * math.atan2(2.0 * A[p][q], diff)
        c, s = math.cos(theta), math.sin(theta)
        for k in range(3):
            if k != p and k != q:
                akp, akq = A[k][p], A[k][q]
                A[k][p] = A[p][k] = c * akp - s * akq
                A[k][q] = A[q][k] = s * akp + c * akq
        app, aqq, apq = A[p][p], A[q][q], A[p][q]
        A[p][p] = c * c * app - 2.0 * s * c * apq + s * s * aqq
        A[q][q] = s * s * app + 2.0 * s * c * apq + c * c * aqq
        A[p][q] = A[q][p] = 0.0
        for k in range(3):
            vkp, vkq = V[k][p], V[k][q]
            V[k][p] = c * vkp - s * vkq
            V[k][q] = s * vkp + c * vkq
    return [A[0][0], A[1][1], A[2][2]], V


def kabsch_superpose(
    coords_a: list[tuple[float, float, float]],
    coords_b: list[tuple[float, float, float]],
) -> tuple[float, list[float]]:
    """Return exact (rmsd_angstrom, per_pair_distances) after optimal Kabsch superposition."""
    n = len(coords_a)
    if n == 0 or n != len(coords_b):
        raise ValueError("Coordinate lists must be non-empty and equal length.")

    ca = [sum(p[k] for p in coords_a) / n for k in range(3)]
    cb = [sum(p[k] for p in coords_b) / n for k in range(3)]
    P = [[p[k] - ca[k] for k in range(3)] for p in coords_a]
    Q = [[q[k] - cb[k] for k in range(3)] for q in coords_b]

    H = [[sum(P[i][r] * Q[i][c] for i in range(n)) for c in range(3)] for r in range(3)]
    HtH = _mat3_mul(_mat3_transpose(H), H)
    evals, V = _jacobi_eig_3x3(HtH)
    order = sorted(range(3), key=lambda i: evals[i], reverse=True)
    evals = [max(evals[i], 0.0) for i in order]
    V = [[V[r][i] for i in order] for r in range(3)]

    HV = _mat3_mul(H, V)
    U = [[0.0] * 3 for _ in range(3)]
    for col in range(3):
        sig = math.sqrt(evals[col])
        if sig > 1e-10:
            for r in range(3):
                U[r][col] = HV[r][col] / sig
    if math.sqrt(evals[2]) <= 1e-10:
        u0 = [U[r][0] for r in range(3)]
        u1 = [U[r][1] for r in range(3)]
        u2 = [
            u0[1] * u1[2] - u0[2] * u1[1],
            u0[2] * u1[0] - u0[0] * u1[2],
            u0[0] * u1[1] - u0[1] * u1[0],
        ]
        norm = math.sqrt(sum(v * v for v in u2)) or 1.0
        for r in range(3):
            U[r][2] = u2[r] / norm

    R = _mat3_mul(V, _mat3_transpose(U))
    if _mat3_det(R) < 0.0:
        for r in range(3):
            U[r][2] = -U[r][2]
        R = _mat3_mul(V, _mat3_transpose(U))

    dists: list[float] = []
    sq_sum = 0.0
    for i in range(n):
        rx = R[0][0] * P[i][0] + R[0][1] * P[i][1] + R[0][2] * P[i][2]
        ry = R[1][0] * P[i][0] + R[1][1] * P[i][1] + R[1][2] * P[i][2]
        rz = R[2][0] * P[i][0] + R[2][1] * P[i][1] + R[2][2] * P[i][2]
        d2 = (rx - Q[i][0]) ** 2 + (ry - Q[i][1]) ** 2 + (rz - Q[i][2]) ** 2
        sq_sum += d2
        dists.append(math.sqrt(d2))
    return round(math.sqrt(sq_sum / n), 6), dists


def kabsch_rmsd(
    coords_a: list[tuple[float, float, float]],
    coords_b: list[tuple[float, float, float]],
) -> float:
    rmsd, _ = kabsch_superpose(coords_a, coords_b)
    return rmsd
