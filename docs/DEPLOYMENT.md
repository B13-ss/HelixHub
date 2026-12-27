# Deployment guide

This guide separates a low-cost demo deployment from a durable worker deployment. Provider pricing and free-tier limits change; check the provider dashboard before creating paid resources.

## 1. PostgreSQL

Create or reuse a PostgreSQL database with a provider such as Neon, Supabase or Render. Copy its connection URL. For a Render service in the same region, prefer the Internal Database URL. Set it as `DATABASE_URL` on the API service and (if used) the worker. The settings layer normalizes `postgres://` and `postgresql://` to SQLAlchemy's asyncpg driver.

## 2. S3-compatible object storage

Create a private bucket and a scoped read/write token. Configure `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` and `S3_REGION`. Do not use public bucket access for private MSA artifacts.

## 3. Configure scoped API keys

The hosted API requires API-key authentication for analysis, job reads, MSA cache access and uploads. Generate a key locally:

```bash
python scripts/generate_api_key_hash.py --tenant research-team --scopes "read submit upload"
```

The script prints a raw key once and a SHA-256 configuration entry. Put the configuration entry in Render as `HELIX_API_KEY_HASHES`; give the raw key to its intended user through a secure channel. Do not put the raw key in Git, README, `NEXT_PUBLIC_*` variables, screenshots or issue posts. Use a different tenant and key per user/team.

`HELIX_API_KEY_HASHES` accepts comma-separated entries in this format: `sha256_digest|read submit upload|tenant-id`.

## 4. Deploy the API on Render

1. Push the repository to GitHub and create a Render Blueprint from `render.yaml`, or configure the Docker service manually. If you are reusing the existing Render service from the earlier failed deploy, clear its custom **Docker Command** field so the Dockerfile startup command is used.
2. Set `DATABASE_URL`, `HELIX_API_KEY_HASHES`, `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` and `CORS_ORIGINS`.
3. Keep `HELIX_ENABLE_LOCAL_ESM=false` on CPU/free instances unless you deliberately provision the required compute and model dependencies.
4. The Docker startup command runs a legacy-aware Alembic migration bootstrap before Uvicorn and binds to Render's `PORT`. Back up your database before the first deployment that applies migrations.
5. Verify `https://<service>.onrender.com/health`.

The default `render.yaml` keeps the in-process job runner enabled for a simple demo deployment. In-process jobs can be interrupted by restarts and are not a durable queue execution strategy.

## 5. Optional dedicated worker

For durable background execution, create a second Render Blueprint using `render-worker.yaml`, set the same database and S3 environment values, then set `HELIX_RUN_IN_PROCESS_WORKER=false` on the API. Render background workers require a paid plan; do not create this service unless that cost is acceptable. The worker command is `python -m app.worker.loop`.

## 6. Deploy the Next.js frontend

1. Import the repository into Vercel and set the root directory to `apps/web`.
2. Set `NEXT_PUBLIC_API_URL=https://<service>.onrender.com`. This is a public base URL, not a secret.
3. Set `CORS_ORIGINS` on the API to the exact Vercel origin.
4. Deploy and open `/workspace`. The workspace asks the user for a scoped API key and sends it in request headers; the key is held in page state and is not written to local storage.

## 7. Smoke checks

- `GET /health` works without authentication.
- `GET /api/v1/models` returns the model catalog.
- `POST /api/v1/sequences/validate` without a key returns 503 in production; with a key carrying `submit`, it returns validation output.
- `POST /api/v1/embeddings` requires `submit`; reading its job requires `read` and the same tenant.
- MSA upload requires `upload`, checks the upload size, and stores the artifact under a tenant-specific object prefix.
- A key from another tenant must receive 404 when reading a job it does not own.

## 8. Rollback and database safety

Take a database backup before deployment. Migrations are forward-applied by the container entrypoint. Do not manually delete `alembic_version` or tables to force a deployment. If migration fails, inspect the first database error and restore/reconcile from a backup rather than repeatedly restarting the service.
