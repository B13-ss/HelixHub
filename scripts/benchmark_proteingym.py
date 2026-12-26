#!/usr/bin/env python3
"""Benchmark real ProteinGym/DMS CSV data without fabricating scientific results."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import platform
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "packages/helix-py/src"))
sys.path.insert(0, str(ROOT / "apps/api"))

REFERENCE_SEQUENCE = "MVRKTYQGSYGFRLGFLHSGTAKSVTCTYSPALNKMFCQLAKTCPVQLWVDSTPPPGTRVRAMAIYKQSQHMTEVVRRCPHHERCSDSDGLAPPQHLIRVEGNLRVEYLDDRNTFRHSVVVPYEPPEVGSDCTTIHYNYMCNSSCMGGMNRRPILTIITLEDSSGNLLGRNSFEVRVCACPGRDRRTEEENLRKKGEPHHELPPGSTKRALPNNT"
MINI_DMS_PANEL: list[dict[str, Any]] = [
    {"position": 4, "wildtype": "K", "mutant": "R", "experimental_fitness": 0.12, "label": "K4R"},
    {"position": 4, "wildtype": "K", "mutant": "P", "experimental_fitness": -2.40, "label": "K4P"},
    {"position": 10, "wildtype": "Y", "mutant": "F", "experimental_fitness": 0.05, "label": "Y10F"},
    {"position": 10, "wildtype": "Y", "mutant": "D", "experimental_fitness": -2.80, "label": "Y10D"},
    {"position": 13, "wildtype": "R", "mutant": "H", "experimental_fitness": -3.10, "label": "R13H"},
    {"position": 13, "wildtype": "R", "mutant": "Q", "experimental_fitness": -2.95, "label": "R13Q"},
    {"position": 24, "wildtype": "S", "mutant": "T", "experimental_fitness": 0.18, "label": "S24T"},
    {"position": 28, "wildtype": "Y", "mutant": "C", "experimental_fitness": -2.65, "label": "Y28C"},
    {"position": 41, "wildtype": "C", "mutant": "S", "experimental_fitness": -2.10, "label": "C41S"},
    {"position": 48, "wildtype": "W", "mutant": "L", "experimental_fitness": -2.55, "label": "W48L"},
    {"position": 57, "wildtype": "G", "mutant": "A", "experimental_fitness": -0.25, "label": "G57A"},
    {"position": 60, "wildtype": "V", "mutant": "I", "experimental_fitness": 0.22, "label": "V60I"},
    {"position": 75, "wildtype": "V", "mutant": "E", "experimental_fitness": -2.30, "label": "V75E"},
    {"position": 78, "wildtype": "R", "mutant": "W", "experimental_fitness": -3.20, "label": "R78W"},
    {"position": 90, "wildtype": "E", "mutant": "D", "experimental_fitness": 0.08, "label": "E90D"},
]


def _rank_with_ties(values: list[float]) -> list[float]:
    indexed = sorted(enumerate(values), key=lambda x: x[1])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(indexed):
        j = i
        while j + 1 < len(indexed) and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        rank = (i + j) / 2.0 + 1.0
        for k in range(i, j + 1):
            ranks[indexed[k][0]] = rank
        i = j + 1
    return ranks


def spearman_rho(x: list[float], y: list[float]) -> float:
    if len(x) != len(y) or len(x) < 2:
        raise ValueError("Need >= 2 paired observations for Spearman rho.")
    rx, ry = _rank_with_ties(x), _rank_with_ties(y)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = math.sqrt(sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry))
    return 0.0 if den == 0 else num / den


def pearson_r(x: list[float], y: list[float]) -> float:
    if len(x) != len(y) or len(x) < 2:
        raise ValueError("Need >= 2 paired observations for Pearson r.")
    mx, my = sum(x) / len(x), sum(y) / len(y)
    num = sum((a - mx) * (b - my) for a, b in zip(x, y))
    den = math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
    return 0.0 if den == 0 else num / den


def _load_csv(path: Path, args: argparse.Namespace) -> tuple[str, str, list[dict[str, Any]]]:
    raw = path.read_bytes()
    with path.open(newline="", encoding="utf-8-sig") as fh:
        rows = list(csv.DictReader(fh))
    columns = rows[0].keys() if rows else []
    missing = [c for c in (args.target_seq_col, args.mutant_col, args.score_col) if c not in columns]
    if missing or not rows:
        raise ValueError(f"CSV is empty or missing required columns: {missing}")
    sequence = str(rows[0][args.target_seq_col]).strip().replace(" ", "").upper()
    import re
    variants = []
    for row in rows[: args.max_variants or None]:
        label = str(row[args.mutant_col]).strip().upper()
        match = re.fullmatch(r"([A-Z])(\d+)([A-Z])", label)
        if not match:
            raise ValueError(f"Unsupported mutation '{label}'; expected WT123M notation")
        wt, pos, mt = match.groups()
        variants.append({"position": int(pos), "wildtype": wt, "mutant": mt, "label": label,
                         "experimental_fitness": float(row[args.score_col])})
    return hashlib.sha256(raw).hexdigest(), sequence, variants


def _environment() -> dict[str, str]:
    import importlib.util
    result = {"python": platform.python_version(), "platform": platform.platform()}
    for key, module_name in (("torch", "torch"), ("transformers", "transformers"), ("esm", "esm")):
        if not importlib.util.find_spec(module_name):
            result[key] = "not_installed"
            continue
        try:
            module = __import__(module_name)
            result[key] = str(getattr(module, "__version__", "unknown"))
        except Exception:
            result[key] = "unreadable"
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate ESM-2 or ESMC on a ProteinGym/DMS CSV.")
    parser.add_argument("--csv", type=Path)
    parser.add_argument("--target-seq-col", default="target_seq")
    parser.add_argument("--mutant-col", default="mutant")
    parser.add_argument("--score-col", default="DMS_score")
    parser.add_argument("--max-variants", type=int)
    parser.add_argument("--model", choices=("esm2", "esmc"), default="esm2")
    parser.add_argument("--model-id", default=None)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--smoke-test", action="store_true", help="Use only the illustrative 15-variant panel.")
    parser.add_argument("--self-check", action="store_true")
    args = parser.parse_args()
    started = time.perf_counter()
    if args.self_check:
        result: dict[str, Any] = {"status": "ok", "self_check": "ok", "spearman_identity": spearman_rho([1, 2, 3], [2, 4, 6])}
    else:
        if not args.smoke_test and not args.csv:
            parser.error("--csv is required unless --smoke-test is supplied")
        if args.csv:
            dataset_sha, sequence, variants = _load_csv(args.csv, args)
        else:
            dataset_sha, sequence, variants = "illustrative_smoke_panel_not_a_dataset", REFERENCE_SEQUENCE, MINI_DMS_PANEL
        if not variants:
            raise ValueError("No variants selected")
        if args.model == "esm2":
            from app.adapters.esm2 import ESM2Adapter
            adapter = ESM2Adapter(model_id=args.model_id, enabled=True)
        else:
            from app.adapters.esmc import ESMCAdapter
            adapter = ESMCAdapter(model_id=args.model_id or "esmc_300m", enabled=True)
        scored = adapter.score_mutations(sequence, variants)
        result = {
            "status": "completed" if scored.get("adapter_configured") else "skipped",
            "dataset": {"path": str(args.csv) if args.csv else None, "sha256": dataset_sha, "source_mode": "smoke_test" if args.smoke_test else "csv"},
            "model": {"adapter": args.model, "model_id": getattr(adapter, "model_id", args.model_id), "revision": scored.get("provenance", {}).get("model_revision")},
            "n_variants": len(variants), "provenance": scored.get("provenance"), "message": scored.get("message"),
        }
        scores = scored.get("mutation_scores")
        if scores:
            pred, truth = [float(s["delta_log_prob"]) for s in scores], [float(v["experimental_fitness"]) for v in variants]
            pr, tr = _rank_with_ties(pred), _rank_with_ties(truth)
            result["metrics"] = {"spearman_rho_tie_aware": spearman_rho(pred, truth), "pearson_r": pearson_r(pred, truth), "mae": sum(abs(a - b) for a, b in zip(pred, truth)) / len(pred), "mean_absolute_rank_error": sum(abs(a - b) for a, b in zip(pr, tr)) / len(pred), "n": len(pred)}
            result["scores"] = scores
        else:
            result["metrics"] = None
    result["runtime"] = {"wall_clock_seconds": time.perf_counter() - started}
    result["environment"] = _environment()
    output = json.dumps(result, indent=2, sort_keys=True)
    if args.output:
        args.output.write_text(output + "\n", encoding="utf-8")
    print(output)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, RuntimeError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2), file=sys.stderr)
        raise SystemExit(2)
