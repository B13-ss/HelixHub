# Changelog

## [1.6.0-alpha] - 2026-12-27

### Added
- **Training Lab:** durable API jobs for protein-sequence and mutation data, deterministic feature extraction and splits, CPU Ridge/logistic training, held-out metrics and baselines, artifact hashing/provenance, and model inference.
- **Optional ESM-2 probe:** requires explicit opt-in, local weights, PyTorch, and Transformers; unavailable requirements are reported without simulated training.
- **Studio Training Lab:** upload validation, runtime availability, actual job logs, model registry, provenance display, and inference UI.

### Changed
- Removed the remaining Studio Gemini/Copilot server route, runtime adapter, package, and environment configuration.
- Switched Studio CI and Docker dependency installation to lockfile-enforced `npm ci`.
- Bumped the API release version to `1.6.0-alpha`.

### Scientific limitations
- Training metrics describe only the supplied dataset and split. The bundled demo is synthetic; it is not experimental evidence or independent validation.

## [1.5.2-alpha] - 2026-12-27

### Changed — Replaced Studio CopilotView with VerticalAIView
- **Removed** `apps/studio/src/components/CopilotView.tsx` from the React Studio UI.
- **Added** `apps/studio/src/components/VerticalAIView.tsx` connected to `GET /api/v1/vertical-ai/domains`, `GET /api/v1/vertical-ai/models`, and `POST /api/v1/vertical-ai/recommend` via `helixApi`.
- **Updated** `App.tsx`, `types.ts`, `components/Sidebar.tsx`, `components/OverviewView.tsx`, and `components/CommandPalette.tsx` to route `vertical_ai` (`Vertical AI Hub`) instead of `copilot`.
- **Note:** Legacy Express dev-server Copilot handler (`apps/studio/server.ts`) and `apps/studio/server/modelRuntime.ts` entry are retained untouched for reference only and are not used by the Vite → FastAPI proxy path.

## [1.5.1-alpha] - 2026-12-27

### Changed — Removed Generic LLM Copilot, Added Vertical AI Registry & Recommender
- **Removed** `apps/api/app/api/routes/copilot.py`, `gemini_api_key`/`gemini_model` config fields, `GEMINI_API_KEY`/`GEMINI_MODEL` env entries, and Copilot methods from `apps/studio/src/lib/helixApi.ts`.
- **Added Vertical AI Catalog (`apps/api/app/model_runtime/vertical_catalog.py`):** 14 specialized bioinformatics foundation models spanning 7 domains (`protein`, `structure`, `protein_design`, `evolution`, `genomics`, `single_cell`, `drug_discovery`) with licenses, hardware requirements, input/output modalities, limitations, and honest `runtime_status`.
- **Added Vertical AI API (`apps/api/app/api/routes/vertical_ai.py`):** `GET /api/v1/vertical-ai/domains`, `GET /api/v1/vertical-ai/models`, `GET /api/v1/vertical-ai/models/{model_id}`, and deterministic `POST /api/v1/vertical-ai/recommend`.
- **Verification:** Added `apps/api/tests/test_v151_vertical_ai.py`.

## [1.5.0-alpha] - 2026-12-27

### Added — Unified Platform (Studio Frontend + FastAPI Copilot)
- **Merged React/Vite Studio Frontend (`apps/studio/`):**
  - Added the 17-component HelixHub Studio UI (`Overview`, `Protein`, `Mutation`, `Evolution`, `Structure`, `StructureViewer3D`, `Workflow`, `Copilot`, `ModelLibrary`, `Projects`, `Reports`, `Settings`, `CommandPalette`, `ScientificCharts`, `PlannedDomainView`, `Sidebar`, `ToastHost`).
  - Stripped internal `.aistudio/` logs/screenshots to keep the repository lean.
  - Preserved existing `apps/web` Next.js workspace untouched for full backward compatibility.
  - Added typed FastAPI client `apps/studio/src/lib/helixApi.ts` and dev proxy in `apps/studio/vite.config.ts` pointing `/api` and `/health` to FastAPI (`http://localhost:8000`).
- **FastAPI Scientific AI Copilot (`apps/api/app/api/routes/copilot.py`):**
  - Added `GET /api/v1/copilot/status` and `POST /api/v1/copilot` backed by server-side `GEMINI_API_KEY` via `httpx` (zero new required dependencies).
  - Protected by `require_scope("submit")`; fails honestly with HTTP `503` when `GEMINI_API_KEY` is unset.
  - Enforces 3-tier evidence system prompt (`deterministic_computation`, `computational_prediction`, `experimental_evidence`).
- **Verification:** Added `apps/api/tests/test_v150_unified.py`.

## [1.4.1-alpha] - 2026-12-27

### Reliability & Workflow Semantics
- **DAG Engine (`apps/api/app/workflows/engine.py`, `schema.py`):**
  - Added parallel wave execution via `ThreadPoolExecutor` (`max_workers`).
  - Added structured `upstream_outputs` propagation from completed dependencies into dependent handlers (backward-compatible with 2-argument handlers).
  - Enforced `optional` step semantics and blocked downstream steps when required upstream steps fail or are missing tools.
  - Added honest `partial` workflow status so skipped required `external_cli` steps or failed optional steps never report `completed`.
- **Database Initialization (`apps/api/app/db/base.py`):**
  - In `APP_ENV=production`, `init_db()` now verifies connectivity (`SELECT 1`) instead of calling `Base.metadata.create_all()`; schema upgrades are managed strictly by Alembic migrations.
- **Documentation & Tests:**
  - Synchronized `CHANGELOG.md`, `docs/ROADMAP.md`, `README.md`, `apps/api/pyproject.toml`, and `apps/api/app/__init__.py` to `1.4.1-alpha`.
  - Added `apps/api/tests/test_v141_reliability.py` (8 focused tests for parallelism, upstream outputs, failure propagation, optional gating, CLI honesty, and DB init policy).

## [1.4.0-alpha] - 2026-12-27

### Added
- **Unified Model Runtime (`apps/api/app/model_runtime/`):** hardware detection, capability interfaces, strict `ModelRegistry`, and standardized provenance builder.
- **DAG Scientific Workflow Engine (`apps/api/app/workflows/`):** topological wave planner, cycle/missing-dependency detection, and `protein_intelligence_v1`, `long_read_assembly_qc_v1`, and `rnaseq_qc_v1` templates.
- **Domain Modules (`apps/api/app/domains/`):** Panache-compatible TSV/GFF3 pangenome analyzer and honest host CLI tool probe.
- **Platform API (`apps/api/app/api/routes/platform.py`):** runtime hardware/tools, workflow validation/execution, and pangenome analysis endpoints.

### Fixed & Hardened
- Fixed `services/jobs.py` `supported_tasks` validation and mutation validation.
- Fixed `services/catalog.py` so unmounted models (`vesm-35m`, `esmfold2`) never report `configured_unverified`.
- Tenant-scoped S3 keys for embeddings, probabilities, and structures; added S3 write warning logs and dynamic adapter model names in worker messages.
- Hardened `RateLimitMiddleware` (`Content-Length` validation + idle bucket eviction) and production `Settings` (reject wildcard CORS and default `minioadmin` creds).
- Added ESM-2 `>1022` aa and `temperature > 0` guards and removed silent non-PCA fallback.
- Fixed `apps/web/Dockerfile` to serve Next.js standalone output and corrected `README.md` (`Three.js`).

## Unreleased — v1.3.0 preparation

### Security and tenancy
- Applied scoped API-key authentication to analysis, sequence validation and MSA endpoints.
- Added tenant ownership filters to embedding, token-probability and mutagenesis job reads.
- Scoped MSA cache records and object keys by tenant.
- Bounded MSA uploads and added an explicit 413 response for oversized files.

### Deployment
- Docker startup now runs a legacy-aware Alembic migration bootstrap and honors Render's `PORT`.
- Added an optional `render-worker.yaml` dedicated worker blueprint; note that Render background workers require a paid plan.
- Added API-key digest generation instructions and required production configuration.

### Community and packaging
- Added Colab quickstart notebook, GitHub metadata guide, contribution/security docs and launch drafts.
- Prepared Python SDK version 0.3.0 and a PyPI trusted-publishing workflow; no package has been published by this change.


## [1.2.0-alpha] - 2026-12-26

### Added — HelixHub Scientific Core
- **Mutation Intelligence Engine** (`apps/api/app/services/mutation_intelligence.py`):
  - Mutation notation parsing (`"R78W"` or dict), wildtype & bounds verification, synonymous blocking.
  - Flanking WT/mutant sequence context, exact biophysical deltas, `BLOSUM62` score, and local motif gain/loss detection.
  - Optional structural context (PDB/mmCIF, chain-aware, B-factor vs. `pLDDT`).
  - Optional MSA evolutionary conservation context (A3M/FASTA).
  - Optional real neural zero-shot scoring (`ESM-2` / `ESMC`, lazy-imported, strictly opt-in).
  - Optional user-supplied experimental DMS measurement slot.
  - Explicit 3-tier evidence separation (`deterministic_computation`, `computational_prediction`, `experimental_evidence`) and `limitations` list.
- **Evolution Engine** (`apps/api/app/services/evolution_intelligence.py`):
  - Pure-Python A3M/FASTA parser (strips lowercase insertions), column Shannon entropy, conservation score (`0.0–1.0`), gap fraction, and consensus residue.
- **Intelligence Orchestrator** (`apps/api/app/services/orchestrator.py`):
  - Single entry point coordinating Sequence + Structure + Evolution + Mutation + optional Neural Inference into one timestamped, SHA-256-anchored report.
- **New FastAPI Endpoints** (`apps/api/app/api/routes/intelligence.py`):
  - `POST /api/v1/intelligence/mutations`
  - `POST /api/v1/intelligence/evolution`
  - `POST /api/v1/intelligence/orchestrate`
- **Live Verification (`apps/api/tests/test_mutation_intelligence.py`):** 4/4 checks passing live (12/12 total scientific core tests passing live; 61/61 Python files compile).

## [1.1.0-alpha] - 2026-12-26

### Scientific Integrity & Accuracy Fixes
- **Sequence-Aligned Structural Superposition (`apps/api/app/services/comparisons.py`):**
  - Replaced blind positional `CA` pairing (`[:min_len]`) with **Needleman-Wunsch (BLOSUM62)** residue alignment between chain sequences before running Kabsch superposition.
  - Added Zhang-Skolnick **TM-score** (`tm_score_norm_a`, `tm_score_norm_b`) over aligned superposed pairs, clearly annotated as sequence-aligned (not fold-only TM-align).
- **Chain-Aware Contacts (`apps/api/app/services/structure_intelligence.py`):**
  - Split `intra_chain_contact_count` (same chain AND `|res_seq_i - res_seq_j| >= min_seq_separation`) from `inter_chain_contact_count` (`chain_i != chain_j`).
  - Added `focus_chain` support and separate `intra_chain_neighbors` / `inter_chain_neighbors`.
- **Experimental B-factor vs. AlphaFold `pLDDT` Distinction:**
  - Added `bfactor_mode: "auto" | "plddt" | "experimental_bfactor"` with header auto-detection (`ALPHAFOLD`, `AF-`, `ESMFOLD`, `COLABFOLD`, `PLDDT`, `BOLTZ`).
  - Experimental structures report `mean_bfactor`, `median_bfactor`, `min_bfactor`, `max_bfactor` with explicit warning rather than mislabeling them as `pLDDT` bins.
- **mmCIF Support:** Added pure-Python `_atom_site.` parser (`parse_mmcif_ca_atoms`) with automatic PDB/mmCIF detection.
- **Expanded Scientific Validation (`apps/api/tests/test_scientific_engines.py`):** **8/8 tests passing live** (including leading-insertion rotated-fold RMSD `< 1e-4`, chain-aware contact separation, B-factor vs pLDDT, and mmCIF parsing).

## [1.0.0-alpha] - 2026-12-26

### Added
- **Sequence Intelligence Engine** (`apps/api/app/services/sequence_intelligence.py`):
  - Full 20-AA composition (counts & fractions).
  - Shannon entropy (bits) and low-complexity region detection.
  - Sliding-window Kyte-Doolittle hydrophobicity and pH 7.0 charge profiles.
  - Curated local PROSITE-style regex motif scanner (clearly labeled `local_regex_scan`, distinct from remote InterPro/Pfam).
  - Exact global pairwise **Needleman-Wunsch** alignment with `BLOSUM62` and linear gap penalty.
- **Structure Intelligence Engine** (`apps/api/app/services/structure_intelligence.py`):
  - Pure-Python PDB `CA` atom parser and AlphaFold `pLDDT` / B-factor quality distribution.
  - `CA-CA` long-range contact map detection and residue neighborhood context lookup.
  - Exact rigid-body **Kabsch superposition RMSD** using 3x3 symmetric Jacobi eigendecomposition (zero numpy dependency).
- **Protein Comparison Engine** (`apps/api/app/services/comparisons.py`):
  - Combines Needleman-Wunsch alignment, physicochemical deltas, and optional Kabsch `CA` RMSD.
- **New FastAPI Routes** (`apps/api/app/api/routes/intelligence.py`):
  - `POST /api/v1/intelligence/sequence`
  - `POST /api/v1/intelligence/structure/inspect`
  - `POST /api/v1/comparisons`
- **Live Verification Suite** (`apps/api/tests/test_scientific_engines.py`): 5/5 tests passing locally.

### Fixed (carried forward from v0.5.1 Reliability Release)
- Replaced in-memory `_JOBS` dictionary in `services/jobs.py` with PostgreSQL/SQLAlchemy `AnalysisJob`.
- Added stale `running` job recovery (`recover_stale_running_jobs`) in `apps/api/app/worker/loop.py`.
- Fixed nested quote YAML syntax bug in `docker-compose.yml` API healthcheck.
- Removed hardcoded `or "main"` fallback from `apps/api/app/adapters/esm2.py`.
- Fixed dummy SHA-256 in `apps/api/tests/test_api.py` and multiline string literal in `AnalysisWorkspace.tsx`.
- Added root MIT `LICENSE`.
