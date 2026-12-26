# HelixHub Community Launch Kit

Ready-to-post, hype-free technical announcements tailored to each community.

---

## 1. Reddit (`r/bioinformatics`)

**Title:** I built HelixHub — an open-source, zero-GPU pre-flight validator, SHA-256 MSA cache, and 3Dmol.js mutagenesis workbench (MIT)

**Body:**
Running protein modeling pipelines (AF3/Boltz-2/ESM-2) usually breaks in the same mundane ways: recomputing identical `.a3m` MSAs, catching wildtype residue mismatches *after* a GPU job starts, or fighting dependency mismatches just to inspect a residue on a PDB structure.

I just open-sourced **HelixHub v0.2** (FastAPI + Next.js + `helix-py` SDK/CLI, MIT license) to tackle the pre-flight and caching layer cleanly:

- **Single-source-of-truth validation:** `helix validate` normalizes FASTA/raw sequences, flags ambiguous symbols (`BJOUXZ`), computes SHA-256 digests, and blocks out-of-bounds / wildtype-mismatch / synonymous point mutations before queueing compute.
- **Content-addressed MSA cache:** Keyed by `(sequence_sha256, database_bundle)` backed by PostgreSQL + S3/MinIO/R2 with presigned downloads and optional `X-API-Key` write protection.
- **Zero-GPU biophysics:** Exact MW, bisection `pI`, net charge at pH 7.0, Kyte-Doolittle `GRAVY`, aromaticity, and per-mutation ΔMW/Δhydropathy/Δcharge profiles.
- **Live 3Dmol.js + AlphaFold DB streaming:** Load real structures (e.g., `P04637` / TP53) by UniProt ID, color by pLDDT, and highlight staged mutations directly in 3D.
- **No fake inference:** Neural adapters (`HELIX_ENABLE_LOCAL_ESM=true`) are strictly opt-in; when disabled, the API honestly returns `adapter_configured: false`.

Quick CLI test:
```bash
pip install -e packages/helix-py
helix validate MKWVTFISLLFLFSSAYS
helix fetch-pdb P04637 --out tp53.pdb
```

Would love feedback from anyone managing shared MSA caches or self-hosting Boltz-2/ESM-2 — especially on what pre-flight checks (e.g., `.h5ad` Ensembl ID checks for Geneformer or receptor length checks for DiffDock-L) you'd want added next.

---

## 2. Biostars

**Title:** HelixHub: Open-source SHA-256 MSA caching, pre-flight mutation validation, and AlphaFold DB streaming CLI (`helix-py`)

**Body:**
Sharing a small open-source toolkit we put together for labs and developers running protein modeling workflows who want reproducible input validation and alignment caching before hitting GPU workers.

Key features:
- **CLI & Python SDK (`helix-py`, Python ≥3.10):** FASTA parsing, sequence normalization, SHA-256 digesting, MSA cache lookups, and HTTP-streamed AlphaFold DB v4 PDB downloads (`stream_alphafold_pdb`).
- **API & Web Workbench (FastAPI + Next.js + 3Dmol.js):** Upload `.a3m`/`.sto`/`.fasta` alignments once per `(sequence_sha256, database_bundle)`, stage point mutations with automatic wildtype verification, inspect deterministic biophysical deltas (MW, pI, GRAVY, charge), and highlight mutated residues in 3D with pLDDT coloring.
- **Strict honesty on model execution:** Local ESM-2 inference is opt-in via `HELIX_ENABLE_LOCAL_ESM=true`; otherwise jobs report `adapter_configured: false` instead of mocking outputs.

Deployable locally via `docker compose up --build` or on free tiers (Neon/Supabase + Cloudflare R2 + Render + Vercel). Happy to take suggestions on alignment format support (`.a3m`/`.sto`/`.mmCIF`) or dataset streaming priorities.

---

## 3. X / LinkedIn

**Post:**
Too many protein AI workflows fail *before* the GPU even starts: mismatched wildtype residues, recomputed `.a3m` alignments, and messy PDB downloads.

Introducing **HelixHub v0.2** (MIT, open source):
- Zero-GPU pre-flight sequence & mutation validation (`helix-py` SDK + CLI)
- Content-addressed SHA-256 MSA cache (PostgreSQL + S3/MinIO/R2)
- Exact biophysical descriptors & point-mutation deltas (MW, pI, GRAVY, charge)
- Live 3Dmol.js viewer streaming AlphaFold DB v4 PDBs with mutation highlighting
- Strict scientific honesty: no fake neural outputs (`adapter_configured: false` until real ESM-2 weights are enabled)

Deploys locally with one `docker compose up --build` or on $0/month free tiers (Neon + Cloudflare R2 + Render + Vercel).

If you work in protein engineering or bio-ML, what pre-flight check would save you the most debugging time?
