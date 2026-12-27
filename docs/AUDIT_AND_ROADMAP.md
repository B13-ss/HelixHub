# HelixHub Engineering Audit & Roadmap

This document distinguishes code that exists from functionality independently validated in the current release candidate.

## Implemented foundations

- **Sequence validation and SDK:** Python package in `packages/helix-py`, FASTA parsing, alphabet validation and SHA-256 identity.
- **Deterministic biophysics:** physicochemical descriptors and BLOSUM62 mutation scoring.
- **Sequence intelligence:** Shannon entropy, local motif scans, hydropathy/charge profiles and Needleman–Wunsch alignment.
- **Structure intelligence:** PDB/mmCIF CA parsing, chain-aware contacts, pLDDT/B-factor distinction, Kabsch RMSD and aligned TM-score.
- **Evolution/MSA:** alignment conservation, gap fraction, consensus analysis and content-addressed MSA cache.
- **Mutation/orchestration:** deterministic mutation deltas, optional ESM adapters, structural/MSA context and explicit evidence provenance.
- **Jobs:** PostgreSQL-backed `AnalysisJob`, atomic claiming and stale-job recovery through `app.worker.loop`.
- **Frontend:** Next.js workbench and 3Dmol.js protein visualization.

## Security status for v1.3.0 preparation

Scoped API-key authentication is now applied to computational and job endpoints. Job reads and MSA cache records are tenant-scoped, MSA object keys use tenant namespaces, and upload size/format checks are enforced. This is an engineering hardening pass, not a formal security certification or penetration test. The release must still pass two-tenant integration tests against PostgreSQL before being described as production-secure.

## Scientific validation status

- Deterministic unit tests cover core sequence, structure and mutation calculations.
- ESM adapters are optional and must report unavailable status rather than fabricating outputs when dependencies or weights are absent.
- Historical ProteinGym results in the README are reported repository results, not reproduced by this audit. A single 170-variant assay does not establish general mutation-effect prediction accuracy.
- Risk heuristics are not calibrated probabilities and must not be represented as clinical classifications.

## Pending validation and integrations

- Full ProteinGym/DMS validation across multiple held-out assays with baselines, confidence intervals, exact dataset checksums and pinned model revisions.
- External integrations: MMseqs2, HMMER, MAFFT, InterPro, Pfam, FreeSASA, DSSP and TM-align/US-align.
- Additional model adapters and a rigorously validated ESMFold workflow.
- Formal PostgreSQL migration rehearsal, multi-tenant API integration tests and live Render smoke tests.
- Docker image build and Next.js production build in CI.
- Workflow Builder, Dataset Library and Experiment Manager.

## Recommended sequence

1. Close the release gates in `VERIFICATION_REPORT.md`.
2. Publish v1.3.0 only after tests, migrations and deployment checks pass.
3. Reproduce scientific benchmarks before using their numbers in external promotion.
4. Add integrations based on researcher feedback rather than expanding the feature list indiscriminately.
