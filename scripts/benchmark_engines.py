"""Reproducible HelixHub scientific engine benchmark & equivalence harness.

Runs repeated measurements (median, min, max, stdev) and peak memory tracking
via `tracemalloc` across:
  - Sequence Intelligence (100, 1_000, 5_000, 20_000 aa)
  - MSA / Evolution Intelligence (200 seqs at len 100, 200, 500)
  - Needleman-Wunsch global alignment (100, 300, 600, 1_000 aa)
  - Structure Intelligence (100, 500, 1_500, 3_000 residues)
  - Mutation Intelligence (50, 200, 500 mutations on 500-aa sequence; plus PDB batch)
  - Concurrency load (32 simultaneous mixed workloads on 8 threads)

Usage:
  PYTHONPATH=packages/helix-py/src:apps/api python3 scripts/benchmark_engines.py \
      --output /tmp/helixhub/baseline.json --save-refs /tmp/helixhub/refs.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import platform
import random
import statistics
import sys
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Callable

AA = "ACDEFGHIKLMNPQRSTVWY"


def _rand_seq(n: int, seed: int) -> str:
    rng = random.Random(seed)
    return "".join(rng.choice(AA) for _ in range(n))


def _make_pdb(n: int, chains: tuple[str, ...] = ("A",), bfactor: float = 85.0) -> str:
    lines = ["HEADER    HELIXHUB SYNTHETIC BENCHMARK STRUCTURE"]
    chain_len = max(1, n // len(chains))
    atom_idx = 0
    for c_idx, ch in enumerate(chains):
        count = chain_len if c_idx < len(chains) - 1 else (n - atom_idx)
        for r in range(1, count + 1):
            atom_idx += 1
            t = r * 0.6
            # Slightly offset chains so there are both intra- and inter-chain contacts
            x = 10.0 * math.cos(t) + c_idx * 6.0
            y = 10.0 * math.sin(t)
            z = 1.5 * r
            lines.append(
                f"ATOM  {atom_idx:5d}  CA  ALA {ch}{r:4d}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00{bfactor:6.2f}           C"
            )
    lines.append("END")
    return "\n".join(lines)


def _make_a3m(query: str, n_seqs: int, seed: int, ins_prob: float = 0.12, gap_prob: float = 0.08) -> str:
    rng = random.Random(seed)
    lines = [">query", query]
    for k in range(n_seqs):
        s: list[str] = []
        for ch in query:
            r = rng.random()
            if r < gap_prob:
                s.append("-")
            elif r < gap_prob + 0.2:
                s.append(rng.choice(AA))
            else:
                s.append(ch)
            if rng.random() < ins_prob:
                s.append(rng.choice(AA.lower()))
        lines.append(f">seq_{k}")
        lines.append("".join(s))
    return "\n".join(lines)


def _make_mutations(seq: str, count: int, seed: int) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    muts: list[dict[str, Any]] = []
    for _ in range(count):
        pos = rng.randint(1, len(seq))
        wt = seq[pos - 1]
        mt = rng.choice([a for a in AA if a != wt])
        muts.append({"position": pos, "wildtype": wt, "mutant": mt})
    return muts


def _measure(fn: Callable[[], Any], repeats: int = 3) -> tuple[dict[str, float], Any]:
    times_ms: list[float] = []
    peaks_mb: list[float] = []
    last_result = None
    for _ in range(repeats):
        tracemalloc.start()
        t0 = time.perf_counter()
        last_result = fn()
        dt_ms = (time.perf_counter() - t0) * 1000.0
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        times_ms.append(dt_ms)
        peaks_mb.append(peak / (1024.0 * 1024.0))
    return {
        "repeats": repeats,
        "median_ms": round(statistics.median(times_ms), 3),
        "min_ms": round(min(times_ms), 3),
        "max_ms": round(max(times_ms), 3),
        "stdev_ms": round(statistics.stdev(times_ms), 3) if len(times_ms) > 1 else 0.0,
        "peak_mem_mb": round(max(peaks_mb), 3),
    }, last_result


def _hash_obj(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def run_suite(repeats: int = 3, include_3000_pdb: bool = False) -> tuple[dict[str, Any], dict[str, Any]]:
    from app.services import (
        evolution_intelligence as ei,
        mutation_intelligence as mi,
        sequence_intelligence as si,
        structure_intelligence as sti,
    )

    report: dict[str, Any] = {
        "environment": {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
        },
        "benchmarks": {},
    }
    refs: dict[str, Any] = {}

    # 1. Sequence Intelligence
    seq_res = {}
    for n in (100, 1000, 5000, 20000):
        seq = _rand_seq(n, seed=100 + n)
        stats, out = _measure(lambda s=seq: si.analyze_sequence_intelligence(s), repeats=repeats)
        seq_res[str(n)] = stats
        if n == 1000:
            refs["seq_1000_sha256"] = _hash_obj(out)
    report["benchmarks"]["sequence_intelligence"] = seq_res

    # 2. MSA / Evolution Intelligence
    msa_res = {}
    for length in (100, 200, 500):
        q = _rand_seq(length, seed=200 + length)
        a3m = _make_a3m(q, n_seqs=200, seed=300 + length)
        stats, out = _measure(lambda a=a3m, qq=q: ei.analyze_msa_conservation(a, qq), repeats=repeats)
        msa_res[f"200x{length}"] = stats
        if length == 200:
            refs["msa_200x200_sha256"] = _hash_obj(out)
    report["benchmarks"]["msa_evolution"] = msa_res

    # 3. Needleman-Wunsch Alignment
    nw_res = {}
    for n in (100, 300, 600, 1000):
        s1 = _rand_seq(n, seed=400 + n)
        s2 = _rand_seq(n, seed=500 + n)
        r = repeats if n <= 600 else 1
        stats, out = _measure(lambda a=s1, b=s2: si.needleman_wunsch_align(a, b), repeats=r)
        nw_res[f"{n}x{n}"] = stats
        if n in (100, 300):
            refs[f"nw_{n}x{n}"] = out
    report["benchmarks"]["needleman_wunsch"] = nw_res

    # 4. Structure Intelligence (multi-chain A/B)
    pdb_res = {}
    sizes = (100, 500, 1500, 3000) if include_3000_pdb else (100, 500, 1500)
    for n in sizes:
        pdb = _make_pdb(n, chains=("A", "B"))
        r = repeats if n <= 1500 else 1
        stats, out = _measure(lambda p=pdb: sti.inspect_pdb_structure(p, focus_residue=min(25, n // 2), focus_chain="A"), repeats=r)
        pdb_res[str(n)] = stats
        if n == 500:
            refs["pdb_500_sha256"] = _hash_obj(out)
            refs["pdb_500_summary"] = {
                "intra": out["contacts"]["intra_chain_contact_count"],
                "inter": out["contacts"]["inter_chain_contact_count"],
                "sample_intra": out["contacts"]["sample_intra_chain_contacts"][:20],
                "sample_inter": out["contacts"]["sample_inter_chain_contacts"][:20],
                "focus_neighbor_count": out["focus_residue_context"]["neighbor_count"],
                "focus_neighbors": out["focus_residue_context"]["neighbors"],
            }
    report["benchmarks"]["structure_intelligence"] = pdb_res

    # 5. Mutation Intelligence (sequence-only + with PDB)
    mut_res = {}
    q500 = _rand_seq(500, seed=777)
    for count in (50, 200, 500):
        muts = _make_mutations(q500, count, seed=800 + count)
        r = repeats if count <= 200 else 1
        stats, out = _measure(lambda q=q500, m=muts: mi.analyze_mutations(q, m), repeats=r)
        mut_res[f"seq_only_{count}"] = stats
        if count == 50:
            refs["mut_50_seq_sha256"] = _hash_obj(out)
            refs["mut_50_seq"] = out

    # Mutation batch with PDB structure (500 residues, 20 mutations — safe for baseline!)
    pdb500 = _make_pdb(500, chains=("A", "B"))
    muts20 = _make_mutations(q500[:250], 20, seed=999)
    stats_pdb, out_pdb = _measure(
        lambda: mi.analyze_mutations(q500[:250], muts20, structure_text=pdb500, focus_chain="A"),
        repeats=1,
    )
    mut_res["with_pdb500_20"] = stats_pdb
    refs["mut_20_pdb500_sha256"] = _hash_obj(out_pdb)
    refs["mut_20_pdb500"] = out_pdb
    report["benchmarks"]["mutation_intelligence"] = mut_res

    # 6. Concurrency Load (32 simultaneous mixed workloads on 8 threads)
    seq_load = _rand_seq(1000, seed=1234)
    mut_load = _make_mutations(seq_load, 40, seed=1235)
    t0 = time.perf_counter()
    errors = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(si.analyze_sequence_intelligence, seq_load) for _ in range(16)]
        futs += [ex.submit(mi.analyze_mutations, seq_load, mut_load) for _ in range(16)]
        for f in as_completed(futs):
            try:
                f.result()
            except Exception:
                errors += 1
    total_ms = (time.perf_counter() - t0) * 1000.0
    report["benchmarks"]["concurrency_32"] = {
        "tasks": 32,
        "workers": 8,
        "total_ms": round(total_ms, 2),
        "throughput_tasks_per_sec": round(32.0 / (total_ms / 1000.0), 2),
        "errors": errors,
    }

    return report, refs


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    parser.add_argument("--save-refs", default=None)
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--include-3000-pdb", action="store_true")
    args = parser.parse_args()

    report, refs = run_suite(repeats=args.repeats, include_3000_pdb=args.include_3000_pdb)
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(report, indent=2), encoding="utf-8")
    if args.save_refs:
        Path(args.save_refs).write_text(json.dumps(refs), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
