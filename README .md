<div align="center">

# HelixHub

### Protein Intelligence. Scientific Integrity. Developer Infrastructure.

**An open-source computational protein science platform** combining sequence and structure analysis, content-addressed MSA caching, mutation workflows, and an interactive molecular workbench.

<p>
  <a href="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml">
    <img src="https://github.com/B13-ss/HelixHub/actions/workflows/ci.yml/badge.svg" alt="CI status">
  </a>
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12+">
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/License-MIT-CCFF00?labelColor=111111" alt="MIT License">
</p>

<p>
  <a href="#quickstart">Quickstart</a> ·
  <a href="#capabilities">Capabilities</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#python-sdk--cli">Python SDK &amp; CLI</a> ·
  <a href="#documentation">Documentation</a>
</p>

</div>

---

## The idea

Protein research workflows often rely on disconnected scripts, repeated data retrieval, and tools that make it difficult to trace how a result was produced.

HelixHub brings important parts of that workflow into one developer-oriented platform: validate inputs, analyze sequences and structures, reuse alignment artifacts, organize mutation jobs, and inspect molecular structures through a web workbench.

> **Scientific integrity is a design constraint:** HelixHub distinguishes deterministic computation, model-based prediction, and experimental evidence. It must not present a validation result as a prediction or an unexecuted model as a completed inference.

## Capabilities

### Sequence intelligence
- Protein sequence validation, alphabet checks, and SHA-256 identifiers.
- Amino-acid composition, Shannon entropy, and low-complexity detection.
- Hydrophobicity and charge profiles.
- Local motif scanning using PROSITE-style patterns.
- Global Needleman–Wunsch alignment with BLOSUM62.

### Structure intelligence
- PDB and mmCIF parsing for C-alpha atom data.
- Explicit distinction between AlphaFold pLDDT confidence and experimental X-ray B-factors.
- Chain-aware intra-chain and inter-chain contact analysis.
- Residue-neighborhood inspection.
- Sequence-aligned Kabsch superposition and RMSD.
- TM-score calculation over aligned residue pairs.

### Evolution and MSA workflows
- Content-addressed storage for A3M, Stockholm, and FASTA alignment artifacts.
- PostgreSQL metadata with S3-compatible artifact storage (S3, MinIO, or Cloudflare R2).
- Query-sequence SHA-256 integrity checks.
- A3M lowercase-insertion handling.
- Alignment conservation, gap-fraction, and consensus-residue analysis.

### Mutation analysis and orchestration
- Wild-type and mutant context reconstruction.
- Deterministic physicochemical deltas and motif gain/loss analysis.
- Optional structural and MSA context.
- Optional ESM-2 and ESMC zero-shot scoring adapters.
- Separate result categories:
  - `deterministic_computation`
  - `computational_prediction`
  - `experimental_evidence`

### Platform and API
- FastAPI backend and OpenAPI documentation.
- Next.js web workspace with 3Dmol.js molecular visualization.
- Python SDK and command-line interface.
- Database-backed analysis-job queue with atomic claiming and stale-job recovery.
- Scoped API-key access (`read`, `submit`, and `upload`).
- Tenant-aware job and MSA artifact isolation.
- JSON and CSV report exports.

## Visual overview

```mermaid
flowchart LR
    A[FASTA / PDB / MSA] --> B[Pre-flight validation]
    B --> C[Sequence and structure analysis]
    C --> D[Evolution and mutation workflows]
    D --> E[Evidence-aware results]
    D --> F[Optional ESM-2 / ESMC adapters]
    E --> G[Reports and provenance]
```

*Add verified screenshots of the running web workspace here. Do not use mockups as evidence of a deployed or working feature.*

## Architecture

```mermaid
flowchart TB
    WEB["Next.js + 3Dmol.js<br/>apps/web"]
    SDK["Python SDK / CLI<br/>packages/helix-py"]
    API["FastAPI<br/>apps/api"]
    CORE["Analysis services and orchestrator"]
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

## Scientific integrity

HelixHub follows a strict **no fake inference** principle.

- Deterministic calculations are identified as deterministic calculations.
- Model-based scores are reported as computational predictions, not experimental facts.
- Experimental measurements are kept distinct from computational outputs.
- If an inference adapter or its required model dependencies are unavailable, the platform should report that inference was not configured or executed.
- Benchmark figures are reported with their dataset, environment, and reproduction status wherever available.

This separation is essential: a successful input validation or deterministic analysis is not evidence that a neural model has run.

## Quickstart

### Requirements

- Python 3.12+
- Node.js and npm for the web workspace
- Docker Compose for the containerized local stack
- PostgreSQL and S3-compatible storage when running services outside the supplied Compose setup

### Run the backend services

From the repository root:

```bash
cp .env.example .env
docker compose up --build
```

When the services are ready:

- API: `http://localhost:8000`
- OpenAPI documentation: `http://localhost:8000/docs`
- MinIO console (when enabled by the Compose configuration): `http://localhost:9001`

### Run the web workspace

In a second terminal:

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:3000/workspace`.

> Configure the environment variables described in `.env.example` and the deployment documentation before using the application with non-local services.

## Python SDK & CLI

Install the SDK in editable mode:

```bash
pip install -e packages/helix-py
```

The distribution is named `helix-py`. Until an official package release is announced, use the repository installation instructions.

Example CLI commands:

```bash
helix validate MKWVTFISLLFLFSSAYS
helix msa-check MKWVTFISLLFLFSSAYS --bundle uniref90_mgnify_pdb --api-url http://localhost:8000
helix fetch-pdb P04637 --out tp53.pdb
```

Example Python usage:

```python
from helix import (
    HelixClient,
    stream_alphafold_pdb,
    validate_protein_sequence,
)

sequence = "MKWVTFISLLFLFSSAYS"

validation = validate_protein_sequence(sequence)
print(validation.valid, validation.sha256)

pdb_text = stream_alphafold_pdb("P04637")

with HelixClient(
    "http://localhost:8000",
    api_key="your-api-key",
) as client:
    cache = client.check_msa_cache(sequence)
    print("MSA cache hit:", cache["cache_hit"])
```

## API security

The hosted API uses scoped API keys. Generate a tenant-specific key digest with:

```bash
python scripts/generate_api_key_hash.py
```

Configure the generated digest entry in `HELIX_API_KEY_HASHES` on the API service. The web workspace accepts the raw key through its API-key field and sends it in request headers.

**Security notes**
- Never put raw API keys in `NEXT_PUBLIC_*` environment variables.
- Never commit `.env` files, credentials, or private keys.
- Configure production CORS origins and storage credentials explicitly.
- Review [Deployment](docs/DEPLOYMENT.md) before exposing an instance publicly.

## Testing and continuous integration

The repository's GitHub Actions workflow checks the Python SDK, FastAPI backend, and web application.

Run the Python tests from the repository root:

```bash
pip install -e packages/helix-py
pip install -e "apps/api[dev]"
pytest packages/helix-py/tests apps/api/tests
```

Run frontend checks:

```bash
cd apps/web
npm install
npx tsc --noEmit
npm run build
```

For the authoritative current status, see the [latest GitHub Actions runs](https://github.com/B13-ss/HelixHub/actions).

## Benchmark note

The repository includes a ProteinGym v1.3 benchmark report for the assay `B2L11_HUMAN_Dutta_2010_binding-Mcl-1.csv`. The documented run reports 170 single-point variants evaluated on a Google Colab Tesla T4 GPU.

Reported metrics:

| Metric | ESM-2 8M | ESMC-300M |
|---|---:|---:|
| Variants | 170 | 170 |
| Spearman ρ (tie-aware) | 0.1736 | 0.1623 |
| Pearson r | 0.2611 | 0.2783 |
| Mean absolute rank error | 52.07 | 51.99 |
| Wall-clock time | 29.26 s | 18.59 s |

**Reproducibility notice:** These are documented benchmark results, not a claim that every CI run repeats the experiment. Reproduce the assay and inspect its dataset, model, and environment details before relying on the figures. See `docs/VERIFICATION_REPORT.md` and the benchmark script.

## Technology stack

| Layer | Technologies |
|---|---|
| Backend API | Python, FastAPI |
| Web application | Next.js 15, TypeScript |
| Molecular visualization | 3Dmol.js |
| SDK / CLI | Python |
| Database | PostgreSQL, SQLAlchemy 2.0 |
| Artifact storage | S3-compatible storage, MinIO, Cloudflare R2 |
| Local orchestration | Docker Compose |
| Optional model adapters | ESM-2, ESMC |

## Documentation

- [Deployment guide](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Audit and roadmap](docs/AUDIT_AND_ROADMAP.md)
- [Verification report](docs/VERIFICATION_REPORT.md)
- [Community launch guide](docs/LAUNCH.md)
- [GitHub repository setup](docs/GITHUB_SETUP.md)
- [Changelog](CHANGELOG.md)

## Roadmap

HelixHub is an evolving open-source project. Use the repository's issues and project discussions for current priorities. Features described as optional or planned should not be interpreted as fully available in every deployment.

## Contributing

Bug reports, documentation improvements, scientific feedback, and code contributions are welcome.

Before opening a pull request:

1. Explain the problem and the proposed change.
2. Include tests for behavior changes where practical.
3. Keep scientific claims traceable to code, data, or reproducible experiments.
4. Avoid including credentials, private datasets, or sensitive user information.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

HelixHub is released under the [MIT License](LICENSE).
