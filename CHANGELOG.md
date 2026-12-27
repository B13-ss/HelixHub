# Changelog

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
