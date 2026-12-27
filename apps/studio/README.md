# HelixHub Studio

The HelixHub Studio is the secondary scientific workbench for protein projects,
mutations, structures, workflows, and model-runtime status. It runs separately
from the main Next.js application in `../web`.

## Prerequisites

- Node.js 22+
- The HelixHub API running at `http://localhost:8000`
- PostgreSQL, object storage, and the API worker only when exercising persisted
  or artifact-backed features

## Local setup

```bash
cd apps/studio
cp .env.example .env.local
npm ci
npm run dev
```

The Studio server listens on `http://localhost:5173` by default and proxies API
requests to `VITE_API_URL` (default: `http://localhost:8000`).

Configure:

```dotenv
VITE_API_URL=http://localhost:8000
```

The Studio uses the HelixHub API for computational workflows and reports trainer
availability from its live runtime. A trainer is unavailable when its actual
dependencies or local weights are missing; no inference or training metrics are
simulated.

The Training Lab submits durable jobs to the API worker. The CPU Ridge trainer is
available without GPU hardware; the optional ESM-2 probe requires
`HELIX_ENABLE_LOCAL_ESM=true`, installed `torch` and `transformers`, and model
weights available locally. Its sample dataset is explicitly synthetic and must
not be treated as experimental evidence.

To run the API:

```bash
cd ../..
cp .env.example .env
# Set the database and S3 credentials and other required values.
docker compose up --build postgres minio minio-init api worker
```

Then run the Studio in another terminal. The API health endpoints and OpenAPI
documentation are available at `http://localhost:8000/health` and
`http://localhost:8000/docs`.

## Commands

- `npm run dev` - run the Express/Vite development server
- `npm run build` - create the production Vite bundle
- `npm run start` - serve the built application
- `npm run lint` - run the TypeScript checker
- `npm test` - run the biology utility tests

## Scientific behavior

Studio screens that call remote HelixHub APIs return the API's provenance and
evidence classifications. Do not interpret a model configuration or local
adapter status as experimental evidence. See `../../docs/SCIENTIFIC_VALIDATION.md`
for release validation requirements.
