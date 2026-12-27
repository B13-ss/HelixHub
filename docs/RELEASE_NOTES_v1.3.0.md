# HelixHub v1.3.0 — release draft

> Draft only. Do not publish until the release gates in `docs/VERIFICATION_REPORT.md` pass.

## Highlights

- Scoped API-key authentication across analysis and job endpoints.
- Tenant isolation for analysis jobs and MSA cache metadata/artifacts.
- Bounded MSA uploads with explicit oversized-request handling.
- Alembic migration bootstrap for fresh and supported legacy database schemas.
- Render Docker startup now honors the platform-provided `PORT`.
- Optional dedicated background worker deployment configuration.
- Workspace API-key entry without browser persistence.
- Colab CPU quickstart, GitHub setup guidance, contribution policy and community launch drafts.
- Python SDK package prepared as `helix-py` 0.3.0; publication is pending PyPI configuration and release validation.

## Verification status

- Python compile checks: passed.
- Python SDK/API tests: 54 passed; 3 database integration tests were blocked in the audit container because `aiosqlite` could not be installed offline. CI must run the full suite before release.
- Docker build, PostgreSQL migration execution, web build, live deployment and live ProteinGym reproduction: pending.

## Known limitations

- The free Render demo configuration uses an in-process worker, so queued work may be interrupted by service restarts. A separate Render worker is optional and requires a paid plan.
- Historical ProteinGym metrics are documented but were not independently reproduced during this audit.
- HelixHub is research software and is not clinically validated.
