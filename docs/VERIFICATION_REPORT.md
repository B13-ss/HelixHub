# HelixHub v1.2.0-alpha Verification Report

Date: 2026-12-26

## Status summary

The repository was upgraded without fabricating neural scores, DMS measurements, benchmarks, or test results. Deterministic computation, computational prediction, and experimental evidence remain separate in the existing mutation evidence schema.

## Implemented

- `scripts/benchmark_proteingym.py` now requires a caller-provided DMS/ProteinGym CSV unless `--smoke-test` is explicitly selected. It accepts configurable target-sequence, mutation, and score columns, `--max-variants`, ESM-2 or ESMC selection, and JSON output.
- Benchmark reports include the exact input-file SHA-256, tie-aware Spearman rho, Pearson r, MAE, mean absolute rank error, variant count, model revision field, torch/transformers/esm versions, platform, and wall-clock time. Metrics are absent when real neural inference is unavailable.
- ESM-2 mutation scoring batches unique masked positions so multiple substitutions at one residue do not trigger redundant forward passes. ESMC reuses each masked-position forward pass for all substitutions at that position.
- `HELIX_ESM_MODEL_REVISION` is passed to Hugging Face loading and an unresolved pinned revision raises an explicit `RuntimeError` rather than silently falling back.
- `POST /api/v1/intelligence/orchestrate` supports `persist_run=true`; persisted reports are stored in `AnalysisJob` and return `persisted_job_id`.
- `GET /api/v1/jobs/{job_id}/export?format=json|csv` is implemented. CSV exports contain report-level mutation rows and leave unavailable prediction/experimental fields empty rather than inventing values.
- API-key auth supports SHA-256 digests, `secrets.compare_digest`, `read`/`submit`/`upload` scopes, and tenant IDs. Job reads/exports enforce tenant ownership when keys are configured.
- API scientific endpoints have request-size and timeout guards. A migration adds `analysis_jobs.tenant_id`.

## Verified

- `python -m compileall -q scripts apps/api/app apps/api/migrations packages/helix-py/src`: passed.
- `pytest -v packages/helix-py/tests apps/api/tests`: **49 passed, 0 failed, 0 skipped**.
- Benchmark self-check: passed (`spearman_identity=1.0`).
- Explicit benchmark smoke mode: returned `status=skipped` honestly because torch and transformers are not installed; no model scores were emitted.
- CSV benchmark parsing: verified with a temporary two-row CSV; exact SHA-256 was reported and `--max-variants 1` selected one variant.
- SQLite API integration: orchestrator persistence, job retrieval, JSON export, and CSV export all returned HTTP 200.
- API-key check: valid digest authenticated to the configured tenant and scopes; invalid key returned 401.
- Compose YAML: parsed successfully and contained `api`, `worker`, `postgres`, `minio`, `minio-init`, and `web` services.

## Skipped / unavailable

- Official ProteinGym v1.1 live validation was not run because no official assay CSV was supplied and neural dependencies/weights are not installed in the sandbox. The CLI is ready for a caller-supplied CSV, but no scientific score or benchmark number is claimed here.
- Live ESM-2 and ESMC inference was not run: `torch`, `transformers`, and `esm` are not installed. The adapters return explicit unavailable status and `None` artifacts.
- Docker Compose config and up/build smoke tests were not run through Docker because the `docker` executable is unavailable in the environment. YAML syntax was validated independently.

## Remaining limitations

- A production deployment must provision pinned model revisions, model weights, official ProteinGym assay files, PostgreSQL, object storage, and a secret-managed API-key digest configuration.
- ESMC's upstream package does not expose a Hugging Face commit pin through this adapter; its provenance identifies the ESM Cambrian model family. ESM-2 revision pinning is implemented through `HELIX_ESM_MODEL_REVISION`.
- Existing object-storage upload paths retain their prior upload-key behavior; tenant-aware job/report isolation is implemented for `AnalysisJob` and its exports and should be extended to every artifact upload route before multi-tenant production deployment.
