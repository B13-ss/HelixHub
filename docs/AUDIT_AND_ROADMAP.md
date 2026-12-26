# HelixHub Engineering Audit & v1.0 Roadmap

## Verified & Working Today
- **Sequence & Mutation Pre-Flight Validation** (`packages/helix-py` Single Source of Truth) — 12/12 SDK tests passing in CI.
- **Deterministic Biophysics & BLOSUM62 Engine** (`apps/api/app/biophysics.py`) — verified in CI.
- **Sequence Intelligence Engine** (`apps/api/app/services/sequence_intelligence.py`) — Shannon entropy, motifs, profiles, Needleman-Wunsch global alignment (tested live).
- **Structure Intelligence Engine** (`apps/api/app/services/structure_intelligence.py`) — PDB `CA` parser, `pLDDT` quality, contact maps, exact Kabsch RMSD (tested live).
- **Protein Comparison Engine** (`apps/api/app/services/comparisons.py`) — alignment + biophysics deltas + RMSD (tested live).
- **Content-Addressed MSA Cache** — PostgreSQL + S3/MinIO/R2 with query SHA-256 integrity guard and `X-API-Key` upload protection.
- **Database-Backed Job Queue & Standalone Worker** — unified on `AnalysisJob` with atomic claiming and stale-job recovery (`apps/api/app/worker/loop.py`).
- **Live Protein Language Model Adapters** — `ESM2Adapter` (`facebook/esm2_t6_8M_UR50D` verified on CPU, `spearman_rho = 0.2571` on 15-variant smoke panel) and `ESMCAdapter` (`esmc_300m` verified on Tesla T4 GPU, `spearman_rho = 0.0143` on 15-variant smoke panel).
- **Next.js 15 + 3Dmol.js Frontend** (`apps/web`) — `tsc --noEmit` and `next build` passing on GitHub Actions CI.
- **Docker Compose Configuration** — `yaml.safe_load` verified across `postgres`, `minio`, `minio-init`, `api`, `worker`, `web`.

## Explicitly Pending / Not Yet Implemented
- Full-scale **ProteinGym v1.1** experimental DMS benchmarking (current panel is a 15-variant smoke test).
- External bioinformatics binaries/APIs: **MMseqs2**, **HMMER**, **MAFFT**, **InterPro**, **Pfam**, **FreeSASA**, **DSSP**, **TM-align / US-align**.
- Additional model adapters: **ProtT5**, live-benchmarked **VESM-35M**, live **ESMFold** pipeline.
- **Authentication / RBAC / API key hashing** and multi-tenant user isolation.
- **Redis-backed priority queue** (current durable queue uses PostgreSQL polling with atomic `UPDATE`).
- Multi-page **Helix Studio** UI expansion (Workflow Builder, Dataset Library, Experiment Manager, dark/light themes).
- End-to-end **Docker runtime smoke test** (`docker compose up --build`) in a Docker-enabled environment.
