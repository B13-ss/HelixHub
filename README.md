<div align="center">

# 🧬 HelixHub

**Zero-GPU Pre-Flight Validator, Content-Addressed MSA Cache & Protein Biophysics Workbench**

An open-source protein engineering monorepo uniting a **FastAPI** backend, a **Next.js + 3Dmol.js** 3D workbench, and a lightweight **Python SDK/CLI** — built on a strict **"no fake inference"** scientific integrity contract.

<p>
  <a href="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml">
    <img src="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
  </a>
  <a href="https://github.com/B13-ss/HelixHub/stargazers">
    <img src="https://img.shields.io/github/stars/B13-ss/HelixHub?style=flat-square" alt="GitHub Stars" />
  </a>
  <a href="https://github.com/B13-ss/HelixHub/issues">
    <img src="https://img.shields.io/github/issues/B13-ss/HelixHub?style=flat-square" alt="GitHub Issues" />
  </a>
  <a href="https://github.com/B13-ss/HelixHub/commits/main">
    <img src="https://img.shields.io/github/last-commit/B13-ss/HelixHub?style=flat-square" alt="Last Commit" />
  </a>
  <img src="https://img.shields.io/badge/tests-32%2F32%20passing-brightgreen?style=flat-square" alt="Tests 32/32 Passing" />
  <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="MIT License" />
</p>

<p>
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-SQLAlchemy%202.0-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Storage-S3%20%7C%20MinIO%20%7C%20R2-C72E49?style=flat-square" alt="S3 MinIO R2" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/ESM--2%20%26%20ESMC-live%20verified-6A5ACD?style=flat-square" alt="ESM-2 and ESMC Live Verified" />
</p>

[Quickstart](#quickstart) • [Verified Benchmarks](#verified-status--live-benchmarks) • [Architecture](#architecture) • [CLI & SDK](#cli--python-sdk) • [Docs](#documentation)

</div>

---

## Why HelixHub?

Most protein AI web demos silently fabricate scores, skip sequence hygiene, or require a GPU just to validate a FASTA file. **HelixHub** separates deterministic bioinformatics from optional neural inference:

- **Pre-Flight Sequence & Mutation Validation:** Single-source-of-truth alphabet checks (`ACDEFGHIKLMNPQRSTVWY` + explicit ambiguous `BJOUXZ`), SHA-256 normalization, wildtype residue verification, and synonymous mutation blocking across SDK, API, and UI.
- **Content-Addressed MSA Cache:** Deduplicate `.a3m`, `.sto`, and `.fasta` alignments in PostgreSQL + S3/MinIO/R2 by `(sequence_sha256, database_bundle)` with first-query SHA-256 integrity guards, presigned URLs, and optional `X-API-Key` upload protection.
- **Zero-GPU Deterministic Biophysics:** Exact analytical calculations for molecular weight (Da), bisection isoelectric point (`pI`), net charge at pH 7.0, Kyte-Doolittle `GRAVY`, aromaticity, `BLOSUM62` substitution scores, secondary-structure propensities, and point-mutation deltas.
- **Live 3Dmol.js Structure Viewer:** Streams real PDB files from AlphaFold DB v4 (`AF-{uniprot_id}-F1-model_v4.pdb`) with `pLDDT` and `ΔlogP` risk coloring, cartoon/stick/surface toggles, and mutation site highlighting.
- **Opt-In Neural Adapters:** Real Hugging Face `ESM-2` (`HELIX_ENABLE_LOCAL_ESM=true`) and EvolutionaryScale `ESMC` (`HELIX_ENABLE_LOCAL_ESMC=true`) integrations backed by a standalone durable worker (`python -m app.worker.loop`).

---

## Scientific Integrity Guarantee

> HelixHub **never** fabricates neural network predictions. When model weights or GPU dependencies are not mounted, every inference-backed job honestly reports `adapter_configured: false` while still returning real, deterministic biophysical descriptors.

---

## Verified Status & Live Benchmarks

All core unit/integration tests and builds are verified on **GitHub Actions CI** and **Google Colab**, and both neural adapters (`ESM2Adapter` and `ESMCAdapter`) have been verified end-to-end with real downloaded model weights:

| Component / Check | Status | Details |
| --- | --- | --- |
| `packages/helix-py` (`pytest -v`) | **12 / 12 passed** | Validation, FASTA, client, AlphaFold streaming & CLI |
| `apps/api` (`pytest -v`) | **20 / 20 passed** | Biophysics, BLOSUM62, persistence, MSA SHA-256 guard, auditor & adapter contracts |
| **Total test suite** | **32 / 32 passed** | Colab (Python 3.13.18) & GitHub Actions (Python 3.12) |
| `apps/web` (`tsc --noEmit` + `next build`) | **Passed** | GitHub Actions CI (Node 22) |
| Live `ESM-2` (`facebook/esm2_t6_8M_UR50D`) | **Verified (CPU)** | 31.4 MB, `spearman_rho = 0.2571`, `17.4s`, `R78W ΔlogP = -1.5352` |
| Live `ESMC` (`esmc_300m`) | **Verified (T4 GPU)** | 1.33 GB, `spearman_rho = 0.0143`, `43.7s` (incl. load), `R78W ΔlogP = -2.8125` |

*Honest benchmark caveat: Both live runs used the 15-variant illustrative mini-DMS panel built into `scripts/benchmark_proteingym.py` to prove real end-to-end inference and provenance tracking — not an official full-scale ProteinGym v1.1 experimental DMS dataset. Large-scale scientific calibration requires running against real ProteinGym v1.1 CSV assays.*

<details>
<summary><strong>View full live provenance snapshots (ESM-2 & ESMC-300M)</strong></summary>

```text
# ESM-2 (CPU smoke benchmark)
model_id:             facebook/esm2_t6_8M_UR50D
panel:                15-variant mini-DMS reference panel (scripts/benchmark_proteingym.py)
spearman_rho:         0.2571
device:               cpu (torch 2.14.1+cpu, transformers 5.24.1)
seed:                 42
execution_ms:         17395.03
model_revision:       main (unpinned during this run; set HELIX_ESM_MODEL_REVISION to pin)
sample hotspot R78W:  delta_log_prob = -1.5352 (deleterious)

# ESMC-300M (Tesla T4 GPU smoke benchmark)
model_id:             esmc_300m
panel:                15-variant mini-DMS reference panel (scripts/benchmark_proteingym.py)
spearman_rho:         0.0143
device:               cuda (torch 2.14.1+cu130, esm:3.5.1, flash-attn fallback to PyTorch)
seed:                 42
execution_ms:         43658.8 (includes initial weight load)
model_revision:       evolutionaryscale/esm-cambrian
sample hotspot R78W:  delta_log_prob = -2.8125 (deleterious)
sample hotspot V75E:  delta_log_prob = -2.3125 (deleterious)
```

</details>

*Adapter coverage: `ESM2Adapter` and `ESMCAdapter` are verified with real downloaded weights. Other registry entries (`vesm-35m`, `esmfold2`) are currently opt-in catalog entries without live weight benchmarks.*

---

## Architecture

```mermaid
flowchart LR
    Web["Next.js + 3Dmol.js (apps/web)"] --> API["FastAPI Backend (apps/api)"]
    SDK["helix-py SDK / CLI (packages/helix-py)"] --> API
    API --> Bio["Zero-GPU Biophysics & Validator"]
    API --> DB["PostgreSQL (Jobs & MSA Index)"]
    API --> S3["S3 / MinIO / R2 (MSA Artifacts)"]
    API --> AFDB["AlphaFold DB v4 PDB Stream"]
    DB --> Worker["Durable Worker (app.worker.loop)"]
    Worker --> Adapters["Opt-in ESM-2 / ESMC Adapters"]
```

| Path | Responsibility |
| --- | --- |
| `apps/api/` | FastAPI routes, SQLAlchemy 2.0 + Alembic migrations, biophysics engine, S3 store, durable worker & model adapters |
| `apps/web/` | Next.js 15 workbench, 3Dmol.js viewer, token probability heatmap & provenance drawer |
| `packages/helix-py/` | Single-source-of-truth sequence validator, FASTA parser, HTTP client, AlphaFold streaming & `helix` CLI |
| `scripts/` | `benchmark_proteingym.py` mini-DMS zero-shot benchmark with tie-aware Spearman ρ |
| `docs/` | Deployment, architecture, roadmap & launch guides |

---

## Quickstart

### 1. Run Locally with Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

- **API & OpenAPI Docs:** `http://localhost:8000/docs`
- **MinIO Console:** `http://localhost:9001` (`minioadmin` / `minioadmin`)

Run the Next.js workspace in a second terminal:

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000/workspace` to validate sequences, check/upload MSA alignments, stage point mutations, and inspect AlphaFold DB structures in 3Dmol.js.

### 2. Run the Live `ESM-2` Benchmark

```bash
pip install -e packages/helix-py -e "apps/api[esm]"
python scripts/benchmark_proteingym.py --model-id facebook/esm2_t6_8M_UR50D
```

### 3. CLI & Python SDK

```bash
pip install -e packages/helix-py

helix validate MKWVTFISLLFLFSSAYS
helix msa-check MKWVTFISLLFLFSSAYS --bundle uniref90_mgnify_pdb --api-url http://localhost:8000
helix fetch-pdb P04637 --out tp53.pdb
```

```python
from helix import HelixClient, stream_alphafold_pdb, validate_protein_sequence

val = validate_protein_sequence("MKWVTFISLLFLFSSAYS")
print(val.valid, val.sha256)

pdb_text = stream_alphafold_pdb("P04637")

with HelixClient("http://localhost:8000", api_key="your-upload-key") as client:
    cache = client.check_msa_cache("MKWVTFISLLFLFSSAYS")
    job = client.submit_mutagenesis(
        "MKWVTFISLLFLFSSAYS",
        [{"position": 2, "wildtype": "K", "mutant": "D"}],
    )
    print(cache["cache_hit"], job["status"], job["adapter_configured"])
```

---

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Free-tier deployment guide (Neon/Supabase + Cloudflare R2 + Render + Vercel)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System boundaries and data flow
- [docs/ROADMAP.md](docs/ROADMAP.md) — Upcoming milestones
- [docs/LAUNCH.md](docs/LAUNCH.md) — Community launch drafts (Reddit, Biostars, X/LinkedIn)

---

## Contributing & License

Contributions, bug reports, and full ProteinGym v1.1 benchmark runs are welcome via GitHub Issues and Pull Requests.

Released under the [MIT License](https://github.com/B13-ss/HelixHub/blob/main/LICENSE) *(add a `LICENSE` file if not yet present in the repo root)*.
