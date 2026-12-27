# HelixHub v1.3.0 preparation — Verification report

Date: 2026-12-26

## Changes in this preparation branch

- Scoped API-key dependencies were added to analysis, sequence validation, MSA lookup/upload, and intelligence routes. Health and model catalog endpoints remain public.
- Embedding, token-probability and mutagenesis job reads now filter by both job ID/type and authenticated tenant. Existing unified jobs continue to enforce tenant ownership.
- MSA cache metadata gained a tenant ID, a tenant-aware unique constraint and tenant-hashed object-storage prefixes. Migration `0004_msa_tenant_isolation` migrates existing cache rows into the `public` tenant namespace.
- MSA uploads are read with a configured size ceiling (`MAX_MSA_UPLOAD_BYTES`, default 25 MB) and oversized files return HTTP 413.
- Docker runtime now includes Alembic configuration and migration files, bootstraps legacy schemas where detectable, applies pending migrations and binds Uvicorn to `${PORT:-8000}`.
- Render demo blueprint keeps the in-process worker enabled. An optional separate `render-worker.yaml` describes a durable worker; Render background workers require a paid plan.
- The Next.js workspace sends a user-entered scoped API key in request headers; it is held in page state and is not persisted in browser storage.
- Added GitHub metadata guidance, Colab CPU quickstart, contribution/security policies, launch drafts, API-key generator and a PyPI trusted-publishing workflow.

## Checks performed in the audit container

- Python bytecode compilation of API app, migrations and scripts: passed.
- Render, optional worker and Docker Compose YAML parsing: passed.
- Colab notebook JSON validation: passed.
- Python SDK wheel build (`helix_py-0.3.0-py3-none-any.whl`): passed.
- Python SDK + API test suite: **54 passed, 3 blocked**. The three blocked tests require `aiosqlite`, which is declared in `apps/api[dev]` but was unavailable in the offline audit environment. The dependency installation attempt could not reach the package index.
- New API-key digest parsing and tenant-scoped S3 key tests: passed.
- Docker image build, PostgreSQL migration execution, live Render deployment and PyPI publication: not run in this environment.
- Next.js TypeScript check was attempted but blocked because `node_modules` is absent and package downloads are unavailable in this environment; GitHub CI must run the web build after installing dependencies.

## Important release gates

1. Run CI in GitHub; the API test job installs `apps/api[dev]`, including `aiosqlite`.
2. Test migrations on a disposable PostgreSQL database and a sanitized copy of the current production schema before deploying to the real database.
3. Verify API keys from two tenants cannot read one another's jobs or MSA cache entries.
4. Configure `HELIX_API_KEY_HASHES` in Render and provide the corresponding raw key securely to the intended user.
5. Set `NEXT_PUBLIC_API_URL` on Vercel to the Render API origin and `CORS_ORIGINS` on Render to the exact Vercel origin.
6. Re-run ProteinGym from the exact assay CSV and publish its checksum, model revision, dependency versions and raw metrics before presenting the historical benchmark as independently reproduced.
7. Configure the PyPI trusted publisher for `B13-ss/HelixHub`, workflow `Publish Python SDK`, environment `pypi`, then publish only after version and package-name availability checks.

## Scientific limitations

A single assay with 170 variants is not sufficient to establish general mutation-effect prediction quality. Model-derived scores are computational predictions, not experimental evidence or clinical conclusions. Heuristic risk labels are not calibrated probabilities.
