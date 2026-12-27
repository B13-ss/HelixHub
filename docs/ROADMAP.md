# Roadmap

## v1.0–v1.3 — Core Protein Platform (Completed in Alpha)
- Monorepo layout (`apps/api`, `apps/web`, `packages/helix-py`).
- Deterministic protein sequence, structure (PDB/mmCIF), evolution/MSA, and mutation intelligence engines.
- SQLAlchemy 2.0 async persistence, Alembic migrations (`0001`–`0004`), S3/MinIO content-addressed MSA cache.
- Scoped API-key auth (`read`, `submit`, `upload`), tenant-isolated DB reads, durable DB-backed worker with retries.

## v1.4.0–v1.4.1 — Reliability & Platform Foundations (Current)
- Unified `model_runtime/` package (hardware detection, capability interfaces, strict registry, provenance builder).
- Upgraded DAG workflow engine (`apps/api/app/workflows/`) with parallel wave execution, structured `upstream_outputs` propagation, `optional` step semantics, downstream failure blocking, and honest `partial` / `blocked_missing_tools` status reporting.
- Clean-room Panache-compatible pangenome TSV/GFF3 domain module (`domains/pangenome.py`) and honest CLI tool probe (`domains/tools.py`).
- Production `init_db()` strictly verifies DB connectivity (`SELECT 1`) and relies on Alembic migrations instead of `Base.metadata.create_all()`.
- Remaining release gates: run full `pytest` (including `aiosqlite`) and PostgreSQL migrations in CI, build Next.js under Node 22, and retire duplicate in-memory Next.js `/api/v1/**` routes once `NEXT_PUBLIC_API_URL` is enforced.

## v1.5 — Protein Intelligence Workspace
- Unify Sequence / Structure / Evolution / Mutation comparison workflows in the UI and Python SDK.
- Export reproducible scientific reports with full provenance and explicit limitations.
- Add Biopython cross-verification tests against the pure-Python parsers.
- Complete Studio/API integration smoke tests for sequence, job, and artifact flows.
- Complete `docs/SCIENTIFIC_VALIDATION.md` evidence gates before making prediction or calibration claims.

## v1.6 — Verified Multi-Model Runtime
- Pin model revisions and manage weight caches cleanly across CPU and optional GPU workers.
- Benchmark ESM-2 and ESMC across multiple ProteinGym/DMS assays with memory, latency, and calibration reporting.
- Add opt-in structure/design adapters only when licenses and hardware constraints are verified.

## v1.7 — Persistent Workflow Execution & Isolated Tool Workers
- Persist DAG run states, step checkpoints, and artifact links in PostgreSQL + S3.
- Add isolated worker execution for approved external CLI tools (Genomics / RNA-seq / Assembly QC).

## v1.8 — Scientific AI Copilot
- Evidence-grounded assistant interpreting persisted job provenance, uncertainty bounds, and cited literature.
- Never presents computational predictions as experimental evidence.
