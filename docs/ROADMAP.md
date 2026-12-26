# Roadmap

## Milestone 0 — repository foundation (current)
- Monorepo layout, API, frontend shell, SDK package.
- FASTA parsing and protein sequence validation.
- Model catalog metadata and explicit unconfigured inference boundary.
- Local Docker Compose with PostgreSQL.

## Milestone 1 — persistent core
- SQLAlchemy models and Alembic migrations.
- User identity, organizations, projects, roles, API keys.
- Persistent job state and audit log.
- S3-compatible object storage with checksum verification.

## Milestone 2 — first real protein model
- Select model based on license, compute footprint, reproducibility, and scientific fit.
- Implement worker queue and containerized inference adapter.
- Pin model revision and dependencies; record hardware/runtime metadata.
- Benchmark latency, memory, and scientific quality on a documented test set.

## Milestone 3 — scientific workspace
- PDB/mmCIF ingestion and validation.
- Interactive molecular viewer.
- Dataset cards, model cards, versioning, citations, and provenance.

## Milestone 4 — trusted public beta
- Security review, quotas, rate limiting, backups, monitoring.
- Public/private visibility controls and abuse reporting.
- Documentation, example notebooks, and community contribution workflow.
