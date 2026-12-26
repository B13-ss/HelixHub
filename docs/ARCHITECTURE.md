# HelixHub architecture

## System boundaries

- **Web:** Next.js presentation layer. It calls the public API; it does not run scientific models in the browser.
- **API:** FastAPI validates requests, exposes catalog metadata, creates jobs, and coordinates domain services.
- **SDK:** `helix-py` provides typed Python access to sequence utilities and the HTTP API.
- **Metadata database:** PostgreSQL stores users, model cards, dataset metadata, jobs, permissions, and provenance.
- **Object storage:** S3-compatible storage holds FASTA, PDB/mmCIF, embeddings, and result artifacts. Do not store large binary payloads in PostgreSQL.
- **Workers:** isolated workers execute model adapters. GPU scheduling and model weights are separate from the API process.

## Protein-first data flow

1. A user submits a protein sequence or dataset reference.
2. The API validates alphabet, length, and request size; it computes a SHA-256 digest.
3. The API creates a job with an immutable input snapshot/reference and model identifier.
4. A worker claims the job and executes a versioned adapter in an isolated environment.
5. Results and logs are written to object storage; metadata and provenance are written to PostgreSQL.
6. The UI polls or subscribes to job state and displays artifacts (including structure files in a later milestone).

## Important scientific and operational constraints

- Protein sequences use the standard amino-acid one-letter alphabet with explicit support for ambiguous symbols. Validation is not a biological quality assessment.
- A sequence prediction is a model output, not experimental evidence.
- Model weights, training data, and outputs may have distinct licenses and usage restrictions. Each model card must record them.
- Never make private datasets public by default. Object access should use short-lived signed URLs after authorization.
- GPU inference should be asynchronous; API request workers must not hold long-running GPU tasks.

## Initial job lifecycle

`queued -> running -> succeeded | failed`

The scaffold only creates `queued` jobs. It intentionally has no fake worker and returns `adapter_configured: false` until a model adapter is registered.
