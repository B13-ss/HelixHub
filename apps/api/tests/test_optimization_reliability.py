"""Regression and scientific equivalence tests for HelixHub optimizations & reliability.

Runnable via either:
  - `pytest apps/api/tests/test_optimization_reliability.py`
  - `PYTHONPATH=packages/helix-py/src:apps/api python3 -m unittest apps/api/tests/test_optimization_reliability.py`
"""

from __future__ import annotations

import csv
import io
import math
import unittest

from app.services import (
    mutation_intelligence as mi,
    sequence_intelligence as si,
    structure_intelligence as sti,
)


def _sample_pdb(n: int = 80) -> str:
    lines = ["HEADER    HELIXHUB TEST STRUCTURE"]
    for i in range(1, n + 1):
        ch = "A" if i <= n // 2 else "B"
        r = i if ch == "A" else i - n // 2
        t = r * 0.6
        x = 10.0 * math.cos(t) + (0.0 if ch == "A" else 6.0)
        y = 10.0 * math.sin(t)
        z = 1.5 * r
        lines.append(
            f"ATOM  {i:5d}  CA  ALA {ch}{r:4d}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00 85.00           C"
        )
    lines.append("END")
    return "\n".join(lines)


class TestOptimizationAndReliability(unittest.TestCase):
    def test_local_motif_scan_matches_full_scan(self) -> None:
        # Contains N-glycosylation (NXT), PKC (S.K), RGD, Walker A, and C2H2-like span
        seq = "ACDNATSKRGDAAAAAGKTCCCCAAAACAAAAAAAAAAAACHAAAHAAAAAGKTRGDNAT"
        full = {(m["id"], m["start"], m["end"]) for m in si.find_local_motifs(seq)}
        for pos in range(1, len(seq) + 1):
            expected = {sig for sig in full if sig[1] <= pos <= sig[2]}
            actual = {(m["id"], m["start"], m["end"]) for m in si.find_local_motifs_around(seq, pos)}
            self.assertEqual(actual, expected, f"Mismatch at position {pos}")

    def test_ckdtree_matches_bruteforce_contacts(self) -> None:
        pdb = _sample_pdb(120)
        index = sti.build_structure_index(pdb)
        bf = sti._compute_contacts_bruteforce(index, 8.0, 6)
        if index.tree is not None:
            kd = sti._compute_contacts_ckdtree(index, 8.0, 6)
            self.assertEqual(kd[0], bf[0], "intra-chain contact count mismatch")
            self.assertEqual(kd[1], bf[1], "inter-chain contact count mismatch")
            self.assertEqual(kd[2], bf[2], "sample intra-chain contacts mismatch")
            self.assertEqual(kd[3], bf[3], "sample inter-chain contacts mismatch")

    def test_structure_index_focus_query_matches_inspect(self) -> None:
        pdb = _sample_pdb(100)
        idx = sti.build_structure_index(pdb)
        full = sti.inspect_pdb_structure(pdb, focus_residue=20, focus_chain="A")
        ctx = idx.query_residue_context(focus_residue=20, focus_chain="A")
        self.assertEqual(ctx, full["focus_residue_context"])

    def test_mutation_intelligence_with_structure_and_motifs(self) -> None:
        seq = "MNATSKRGDAAAAAGKTCCCCAAAACAAAAAAAAAAAACHAAAHAAAAAGKTRGDNAT"
        pdb = _sample_pdb(60)
        out = mi.analyze_mutations(
            seq,
            ["N2P", "R7W", "K6E"],
            structure_text=pdb,
            focus_chain="A",
        )
        self.assertEqual(len(out["mutations"]), 3)
        for m in out["mutations"]:
            det = m["evidence"]["deterministic_computation"]
            self.assertIsNotNone(det["structure_context"])
            self.assertIsNotNone(det["mutant_biophysics_summary"])
            self.assertIsNone(m["evidence"]["computational_prediction"])
            self.assertIsNone(m["evidence"]["experimental_evidence"])

    def test_job_export_csv_handles_none_and_malformed_results(self) -> None:
        # Avoid importing SQLAlchemy-dependent modules if unavailable
        import ast
        from pathlib import Path

        src = (Path(__file__).resolve().parents[1] / "app/api/routes/jobs.py").read_text(encoding="utf-8")
        tree = ast.parse(src)
        ns: dict = {"csv": csv, "io": io, "Any": object}
        for node in tree.body:
            if isinstance(node, ast.FunctionDef) and node.name in ("_safe_dict", "build_job_export_csv"):
                mod = ast.Module(body=[node], type_ignores=[])
                exec(compile(mod, "jobs.py", "exec"), ns)

        build_csv = ns["build_job_export_csv"]
        for payload in (
            {"id": "j1", "status": "queued", "task": "mut", "model_id": "m", "result": None},
            {"id": "j2", "status": "failed", "task": "mut", "model_id": "m", "result": "corrupt"},
            {"id": "j3", "status": "running", "task": "mut", "model_id": "m", "result": {"mutations": None}},
            {"id": "j4", "status": "completed", "task": "mut", "model_id": "m", "result": {"mutations": {"mutations": ["bad", {"label": "A1G", "evidence": {"computational_prediction": {"delta_log_prob": -0.5}, "experimental_evidence": None}}]}}},
        ):
            text = build_csv(payload)
            rows = list(csv.reader(io.StringIO(text)))
            self.assertGreaterEqual(len(rows), 2)
            self.assertEqual(rows[0][0], "job_id")
            if payload["id"] == "j4":
                self.assertEqual(rows[1][4], "A1G")
                self.assertEqual(rows[1][5], "-0.5")
                self.assertEqual(rows[1][6], "")


if __name__ == "__main__":
    unittest.main()
