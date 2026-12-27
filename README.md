<div align="center">

# HelixHub

**Zero-GPU Pre-Flight Validator, Content-Addressed MSA Cache & Protein Intelligence Platform**

An open-source computational protein science monorepo uniting a **FastAPI** backend, a **Next.js + 3Dmol.js** 3D workbench, and a lightweight **Python SDK/CLI** — built on a strict **"no fake inference"** scientific integrity contract.

<p align="center"> <a href="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml"><img src="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a> <img src="https://img.shields.io/static/v1?label=development&message=v1.3.0-prep&color=0ea5e9&style=flat-square" alt="Development v1.3.0 prep" /> <img src="https://img.shields.io/badge/tests-see%20CI-informational?style=flat-square" alt="Tests see CI" /> <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="MIT License" /> </p>

<p align="center"> <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" /> <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" /> <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" /> <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /> </p>

<p align="center"> <img src="https://img.shields.io/badge/PostgreSQL-SQLAlchemy%202.0-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" /> <img src="https://img.shields.io/static/v1?label=storage&message=S3+MinIO+R2&color=C72E49&style=flat-square" alt="Storage S3 MinIO R2" /> <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" /> <img src="https://img.shields.io/static/v1?label=ProteinGym&message=v1.3&color=6A5ACD&style=flat-square" alt="ProteinGym v1.3" /> </p>

<p align="center"> <a href="https://colab.research.google.com/github/B13-ss/HelixHub/blob/main/notebooks/helixhub_quickstart.ipynb"><img src="https://colab.research.google.com/assets/colab-badge.svg" alt="Open in Colab" /></a> <a href="docs/LAUNCH.md">Community launch guide</a> · <a href="docs/GITHUB_SETUP.md">GitHub repository setup</a> </p>

<p align="center"> <a href="#quickstart">Quickstart</a> · <a href="#proteingym-v13-benchmark-reported-result-reproduce-before-relying-on-it">Benchmarks</a> · <a href="#architecture">Architecture</a> · <a href="#cli--python-sdk">CLI &amp; SDK</a> · <a href="#documentation">Docs</a> </p>

</div>

---

## Visual overview

```mermaid
flowchart LR
  A[FASTA / PDB / MSA] --> B[Pre-flight validation]
  B --> C[Sequence & structure engines]
  C --> D[Evidence-aware analysis]
  D --> E[Reports with provenance]
  D --> F[Optional ESM-2 / ESMC adapters]
```

> Add a real screenshot or short GIF of the running web workbench here once captured from a verified deployment. Do not use mock screenshots as evidence of a live service.

## Key Capabilities

* **Sequence Intelligence:** Pre-flight alphabet & SHA-256 validation, 20-AA composition, Shannon entropy, low-complexity region detection, hydrophobicity & charge profiles, PROSITE-style local regex motif scanning, and exact global **Needleman-Wunsch** alignment (`BLOSUM62`).
* **Structure Intelligence:** Pure-Python **PDB & mmCIF** `CA` atom parsing, explicit separation of **AlphaFold `pLDDT`** vs. **experimental X-ray B-factors**, chain-aware **intra-chain / inter-chain contacts**, residue neighborhood inspection, sequence-aligned **Kabsch superposition RMSD**, and Zhang-Skolnick **TM-score** over aligned pairs.
* **Evolution & MSA Cache:** Content-addressed `.a3m`/`.sto`/`.fasta` storage (PostgreSQL + S3/MinIO/R2) with query SHA-256 integrity checks, A3M lowercase-insertion stripping, column conservation (`0.0–1.0`), gap fraction, and consensus residue analysis.
* **Mutation Intelligence & Orchestrator:** Reconstructs WT vs. mutant context, computes deterministic physicochemical deltas & motif gain/loss, optionally integrates structural/MSA context and real **`ESM-2` / `ESMC`** zero-shot scoring, and strictly separates:
  * `deterministic_computation`
  * `computational_prediction`
  * `experimental_evidence`
* **Production Infrastructure:** Database-backed `AnalysisJob` queue with atomic claiming & stale-job recovery (`python -m app.worker.loop`), SHA-256 API-key auth (`secrets.compare_digest`), scoped access (`read` / `submit` / `upload`), `tenant_id` job isolation, and **JSON/CSV** report exports.

---

## Hosted API authentication

The hosted API requires scoped API keys for analysis and job access. Generate a tenant-specific key using `scripts/generate_api_key_hash.py`; configure only its digest entry in `HELIX_API_KEY_HASHES` on the API service. The web workspace accepts the raw key in its API key field and sends it in request headers without storing it in browser storage. Never expose raw keys in `NEXT_PUBLIC_*` environment variables. See [Deployment](docs/DEPLOYMENT.md).

## Scientific Integrity Guarantee

> HelixHub **never** fabricates neural network predictions, benchmark scores, or experimental measurements. When model weights or GPU dependencies are unavailable, every inference-backed job honestly reports `adapter_configured: false` while still delivering real, deterministic bioinformatics results.

---

## Test Suite & CI

| Check | Result | Environment |
| --- | --- | --- |
| Full `pytest` suite (`packages/helix-py` + `apps/api`) | See the latest CI run | Run locally with the commands below |
| GitHub Actions CI (`ci.yml`) | Live status in the badge above | Python SDK · API · Web |
| Live 5-engine Orchestrator | Historical run described in the verification report; not re-run as part of every CI build | See `docs/VERIFICATION_REPORT.md` for provenance and limitations |

---

## ProteinGym v1.3 Benchmark (reported result; reproduce before relying on it)

Head-to-head zero-shot evaluation executed live on **Google Colab (Tesla T4 GPU)** using `scripts/benchmark_proteingym.py` with batched masked-position inference:

* **Assay:** `B2L11_HUMAN_Dutta_2010_binding-Mcl-1.csv` (**170 real single-point experimental variants**, 198 aa)
* **Dataset SHA-256:** `10150b49b31ac3959c5c088a2d34fd2f8e6cb087c47e3eae902b150933a45f67`
* **Reported environment:** `cuda`, `torch 2.14.1+cu130`, `transformers 5.24.1`, `esm 3.5.1`. This result is documented in the repository; this code audit did not independently re-run the assay.

| Metric | `ESM-2 8M` (`facebook/esm2_t6_8M_UR50D`) | `ESMC-300M` (`esmc_300m`) |
| --- | --- | --- |
| **Variants (`n`)** | 170 | 170 |
| **Spearman ρ (tie-aware)** | **0.1736** | 0.1623 |
| **Pearson r** | 0.2611 | **0.2783** |
| **Mean Abs Rank Error** | 52.07 | **51.99** |
| **Wall-clock time (T4 GPU)** | 29.26 s | **18.59 s** |

*Context: `B2L11_HUMAN_Dutta_2010_binding-Mcl-1` measures protein–protein binding (BIM to Mcl-1). Single-sequence protein language models evaluated without the binding partner typically show moderate correlation on PPI assays.*

---

## Architecture

```mermaid
flowchart LR
    Web["Next.js + 3Dmol.js (apps/web)"] --> API["FastAPI Backend (apps/api)"]
    SDK["helix-py SDK / CLI (packages/helix-py)"] --> API
    API --> Core["Intelligence Orchestrator"]
    Core --> Bio["Sequence / Structure / Evolution / Mutation Engines"]
    API --> DB["PostgreSQL (AnalysisJob & MSA Index)"]
    API --> S3["S3 / MinIO / R2 (MSA Artifacts)"]
    API --> AFDB["AlphaFold DB v4 PDB Stream"]
    DB --> Worker["Durable Worker (app.worker.loop)"]
    Worker --> Adapters["Opt-in ESM-2 / ESMC Adapters"]
```

---

## Quickstart

### 1. Run Locally with Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

* **API & OpenAPI Docs:** `http://localhost:8000/docs`
* **MinIO Console:** `http://localhost:9001` (`minioadmin` / `minioadmin`)

Run the Next.js workspace in a second terminal:

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000/workspace`.

### 2. Run the Official ProteinGym Benchmark CLI

```bash
pip install -e packages/helix-py -e "apps/api[esm]"

HELIX_ENABLE_LOCAL_ESM=true python scripts/benchmark_proteingym.py \
  --csv path/to/assay.csv \
  --model esm2 \
  --model-id facebook/esm2_t6_8M_UR50D \
  --output bench_esm2.json
```

### 3. CLI & Python SDK

```bash
pip install -e packages/helix-py

The SDK distribution is named `helix-py`. A PyPI publishing workflow is prepared, but the package is not published by this repository change; use the editable install above until an official release is announced.

helix validate MKWVTFISLLFLFSSAYS
helix msa-check MKWVTFISLLFLFSSAYS --bundle uniref90_mgnify_pdb --api-url http://localhost:8000
helix fetch-pdb P04637 --out tp53.pdb
```

```python
from helix import HelixClient, stream_alphafold_pdb, validate_protein_sequence

val = validate_protein_sequence("MKWVTFISLLFLFSSAYS")
print(val.valid, val.sha256)

pdb_text = stream_alphafold_pdb("P04637")

with HelixClient("http://localhost:8000", api_key="your-api-key") as client:
    cache = client.check_msa_cache("MKWVTFISLLFLFSSAYS")
    job = client.submit_mutagenesis(
        "MKWVTFISLLFLFSSAYS",
        [{"position": 2, "wildtype": "K", "mutant": "D"}],
    )
    print(cache["cache_hit"], job["status"], job["adapter_configured"])
```

---

## Documentation

* [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Free-tier deployment guide (Neon/Supabase + Cloudflare R2 + Render + Vercel)
* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System boundaries and data flow
* [docs/AUDIT_AND_ROADMAP.md](docs/AUDIT_AND_ROADMAP.md) — Verified capabilities and remaining milestones
* [docs/VERIFICATION_REPORT.md](docs/VERIFICATION_REPORT.md) — Calibration & security verification report
* [docs/LAUNCH.md](docs/LAUNCH.md) — Responsible community launch plan
* [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md) — GitHub About text and topics
* [CHANGELOG.md](CHANGELOG.md) — Release history

---

## License

Released under the [MIT License](LICENSE).