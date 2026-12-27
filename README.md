<div align="center">

<img src="docs/assets/helixhub-readme-banner-1600x500.png" alt="HelixHub — Protein Intelligence Platform" width="100%">

# HELIXHUB

### Protein Intelligence. Scientific Integrity. Developer Infrastructure.

An open-source computational protein science platform bringing together sequence and structure analysis, content-addressed MSA caching, mutation workflows, and an interactive 3D workbench.

<p>
  <a href="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml"><img src="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/development-v1.6.0--alpha-D7FF00?labelColor=111111&style=flat-square" alt="Development version">
  <a href="https://github.com/B13-ss/HelixHub/blob/main/LICENSE"><img src="https://img.shields.io/github/license/B13-ss/HelixHub?style=flat-square&color=D7FF00&labelColor=111111" alt="License"></a>
  <a href="https://github.com/B13-ss/HelixHub/stargazers"><img src="https://img.shields.io/github/stars/B13-ss/HelixHub?style=flat-square&color=D7FF00&labelColor=111111" alt="Stars"></a>
  <a href="https://github.com/B13-ss/HelixHub/network/members"><img src="https://img.shields.io/github/forks/B13-ss/HelixHub?style=flat-square&color=D7FF00&labelColor=111111" alt="Forks"></a>
  <a href="https://github.com/B13-ss/HelixHub/issues"><img src="https://img.shields.io/github/issues/B13-ss/HelixHub?style=flat-square&color=D7FF00&labelColor=111111" alt="Issues"></a>
  <a href="https://github.com/B13-ss/HelixHub/pulls"><img src="https://img.shields.io/github/issues-pr/B13-ss/HelixHub?style=flat-square&color=D7FF00&labelColor=111111" alt="Pull requests"></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/PostgreSQL-SQLAlchemy%202.0-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Three.js-Molecular%20Viewer-7C3AED?style=flat-square" alt="3Dmol.js">
  <img src="https://img.shields.io/badge/Storage-S3%20%7C%20MinIO%20%7C%20R2-C72E49?style=flat-square" alt="Object storage">
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose">
</p>

<p>
  <a href="https://colab.research.google.com/github/B13-ss/HelixHub/blob/main/notebooks/helixhub_quickstart.ipynb"><img src="https://colab.research.google.com/assets/colab-badge.svg" alt="Open in Colab"></a>
  
  <a href="docs/LAUNCH.md">Community launch guide</a> ·
  <a href="docs/GITHUB_SETUP.md">Repository setup</a>
</p>

<p>
  <a href="#overview">Overview</a> ·
  <a href="#capabilities">Capabilities</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#documentation">Documentation</a>
</p>

</div>

---

## Overview

HelixHub is a computational protein science monorepo built around a simple principle: **make scientific workflows easier to run, inspect, and reproduce without overstating what the software has actually computed.**

It combines a FastAPI backend, a Next.js + Three.js molecular workbench, and a lightweight Python SDK/CLI. The platform focuses on pre-flight validation, sequence and structure utilities, reusable multiple-sequence-alignment artifacts, mutation analysis, and evidence-aware reporting.

### The HelixHub visual language

The project identity uses a high-contrast **neon chartreuse + black** palette.

| Color | Hex | Role |
|---|---|---|
| Neon chartreuse | `#D7FF00` | Brand accent and highlights |
| Near black | `#080808` | Primary background |
| White | `#FFFFFF` | Primary text |
| Graphite | `#242424` | Surfaces and separators |

> **Brand asset:** place the approved banner at `docs/assets/helixhub-banner.png`. The banner image is part of the separate HelixHub brand kit.

## Capabilities

<table>
<tr>
<td width="50%" valign="top">

### Sequence intelligence
- Protein sequence validation and SHA-256 identifiers.
- Amino-acid composition and Shannon entropy.
- Low-complexity region detection.
- Hydrophobicity and charge profiles.
- PROSITE-style motif scanning.
- Global Needleman–Wunsch alignment with BLOSUM62.

</td>
<td width="50%" valign="top">

### Structure intelligence
- PDB and mmCIF C-alpha parsing.
- Separate handling of AlphaFold pLDDT and experimental X-ray B-factors.
- Chain-aware intra- and inter-chain contacts.
- Residue-neighborhood inspection.
- Kabsch superposition and RMSD.
- TM-score over aligned residue pairs.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Evolution and MSA cache
- Content-addressed A3M, Stockholm, and FASTA artifacts.
- PostgreSQL metadata with S3-compatible storage.
- Query-sequence SHA-256 integrity checks.
- A3M lowercase-insertion handling.
- Conservation, gap-fraction, and consensus analysis.

</td>
<td width="50%" valign="top">

### Mutation workflows
- Wild-type and mutant context reconstruction.
- Deterministic physicochemical deltas.
- Motif gain/loss analysis.
- Optional structural and MSA context.
- Optional ESM-2 / ESMC zero-shot scoring adapters.
- Evidence-aware result categories.

</td>
</tr>
</table>

### Platform infrastructure
- FastAPI backend with OpenAPI documentation.
- Next.js workspace with Three.js visualization.
- Python SDK and CLI.
- Database-backed analysis-job queue with atomic claiming and stale-job recovery.
- Scoped API-key access: `read`, `submit`, and `upload`.
- Tenant-aware job and MSA artifact isolation.
- JSON and CSV report exports.
- Studio Training Lab for sequence and mutation datasets, deterministic splits,
  background jobs, artifact-backed inference, and honest runtime availability.

Training targets and performance metrics are only as trustworthy as the supplied
dataset and split. The bundled demo is synthetic, and neither it nor held-out
metrics constitute experimental evidence or external validation.

## Scientific integrity: no fake inference

HelixHub distinguishes three fundamentally different kinds of output:

| Category | Meaning |
|---|---|
| `deterministic_computation` | A result produced by an explicit, deterministic algorithm. |
| `computational_prediction` | A result produced by a configured computational model. |
| `experimental_evidence` | A measurement originating from an experiment or a cited experimental dataset. |

A validation result is not a prediction. A configured adapter is not proof that inference ran. A benchmark number is not a universal performance guarantee.

When model weights or required dependencies are unavailable, inference-backed workflows must report that honestly rather than inventing a score.

## Visual workflow

```mermaid
flowchart LR
    A["FASTA / PDB / MSA"] --> B["Pre-flight validation"]
    B --> C["Sequence & structure analysis"]
    C --> D["Evolution / mutation workflows"]
    D --> E["Evidence-aware results"]
    E --> F["Reports & provenance"]
    D -. optional .-> G["ESM-2 / ESMC adapters"]
```

## Architecture

```mermaid
flowchart TB
    WEB["Next.js + Three.js<br/>apps/web"]
    SDK["Python SDK / CLI<br/>packages/helix-py"]
    API["FastAPI<br/>apps/api"]
    CORE["Analysis services"]
    DB[("PostgreSQL")]
    STORE[("S3 / MinIO / R2")]
    WORKER["Durable worker"]
    MODELS["Optional ESM-2 / ESMC adapters"]
    AFDB["AlphaFold DB"]

    WEB --> API
    SDK --> API
    API --> CORE
    CORE --> DB
    CORE --> STORE
    CORE --> AFDB
    DB --> WORKER
    WORKER --> MODELS
```

## Quickstart

### Requirements
- Python 3.12+
- Node.js and npm
- Docker Compose for the containerized local stack
- PostgreSQL and S3-compatible storage when running services separately

### Start the local stack

```bash
cp .env.example .env
docker compose up --build
```

Then start the web workspace in another terminal:

```bash
cd apps/web
npm install
npm run dev
```

Open:
- API / OpenAPI: `http://localhost:8000/docs`
- Web workspace: `http://localhost:3000/workspace`
- MinIO console: `http://localhost:9001` (when enabled by the Compose configuration)

Configure `.env` according to `.env.example` and the deployment guide before connecting external services.

## Python SDK & CLI

Install the SDK in editable mode:

```bash
pip install -e packages/helix-py
```

The SDK distribution is named `helix-py`. Use the repository installation until an official package release is announced.

```bash
helix validate MKWVTFISLLFLFSSAYS
helix msa-check MKWVTFISLLFLFSSAYS --bundle uniref90_mgnify_pdb --api-url http://localhost:8000
helix fetch-pdb P04637 --out tp53.pdb
```

Python example:

```python
from helix import HelixClient, stream_alphafold_pdb, validate_protein_sequence

sequence = "MKWVTFISLLFLFSSAYS"

validation = validate_protein_sequence(sequence)
print(validation.valid, validation.sha256)

pdb_text = stream_alphafold_pdb("P04637")

with HelixClient("http://localhost:8000", api_key="your-api-key") as client:
    cache = client.check_msa_cache(sequence)
    print("MSA cache hit:", cache["cache_hit"])
```

## API security

The hosted API uses scoped API keys. Generate a tenant-specific key digest with:

```bash
python scripts/generate_api_key_hash.py
```

Configure the resulting digest entry in `HELIX_API_KEY_HASHES` on the API service.

- Never commit `.env` files, credentials, or private keys.
- Never expose raw API keys through `NEXT_PUBLIC_*` variables.
- Configure production CORS origins and storage credentials explicitly.
- Review [Deployment](docs/DEPLOYMENT.md) before exposing an instance publicly.

## Benchmarks

The repository documents a ProteinGym v1.3 benchmark for assay `B2L11_HUMAN_Dutta_2010_binding-Mcl-1.csv`.

| Metric | ESM-2 8M | ESMC-300M |
|---|---:|---:|
| Variants | 170 | 170 |
| Spearman ρ (tie-aware) | 0.1736 | 0.1623 |
| Pearson r | 0.2611 | 0.2783 |
| Mean absolute rank error | 52.07 | 51.99 |
| Wall-clock time | 29.26 s | 18.59 s |

**Context:** the documented run used a Google Colab Tesla T4 GPU and has not been independently repeated by every CI run. These are exploratory benchmark results, not release-grade model validation or clinical evidence. Reproduction requires the exact assay checksum, model revision, dependency versions, hardware details, and raw metrics. See [`docs/SCIENTIFIC_VALIDATION.md`](docs/SCIENTIFIC_VALIDATION.md), [`docs/VERIFICATION_REPORT.md`](docs/VERIFICATION_REPORT.md), and `scripts/benchmark_proteingym.py`.

## Testing & continuous integration

The GitHub Actions workflow checks the Python SDK, FastAPI backend, and web application.

```bash
# Python
pip install -e packages/helix-py
pip install -e "apps/api[dev]"
pytest packages/helix-py/tests apps/api/tests

# Frontend
cd apps/web
npm install
npx tsc --noEmit
npm run build
```

<p align="center">
  <a href="https://github.com/B13-ss/HelixHub/actions">
    <img src="https://img.shields.io/badge/CI-Latest%20workflow%20runs-D7FF00?style=for-the-badge&labelColor=111111" alt="View CI runs">
  </a>
</p>

## Documentation

| Document | Description |
|---|---|
| [Studio setup](apps/studio/README.md) | Run the Studio and API-backed Training Lab |
| [Deployment](docs/DEPLOYMENT.md) | Deployment configuration and environment variables |
| [Architecture](docs/ARCHITECTURE.md) | System boundaries and data flow |
| [Audit & roadmap](docs/AUDIT_AND_ROADMAP.md) | Verified capabilities and remaining milestones |
| [Verification report](docs/VERIFICATION_REPORT.md) | Calibration and security verification |
| [Community launch](docs/LAUNCH.md) | Responsible launch guide |
| [GitHub setup](docs/GITHUB_SETUP.md) | Repository setup and metadata |
| [Changelog](CHANGELOG.md) | Project history |

## Roadmap

HelixHub is actively evolving. Follow the repository's Issues and Pull Requests for implementation status and upcoming work. Planned capabilities are not presented as completed features.

## Contributing

Bug reports, documentation improvements, scientific feedback, and code contributions are welcome.

1. Open an issue describing the problem or proposal.
2. Keep changes focused and include tests where practical.
3. Make scientific claims traceable to code, data, or reproducible experiments.
4. Never include credentials or private datasets in commits.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Released under the [MIT License](LICENSE).

---

<div align="center">

**HELIXHUB** · Built for reproducible computational protein science.

<a href="https://github.com/B13-ss/HelixHub">GitHub Repository</a> ·
<a href="https://github.com/B13-ss/HelixHub/issues">Report an Issue</a>

</div>
