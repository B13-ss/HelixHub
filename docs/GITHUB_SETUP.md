# GitHub repository setup

Apply these values manually in **B13-ss/HelixHub → Settings / repository About**. This file cannot change GitHub-hosted metadata by itself.

**Description**

Open-source computational protein intelligence platform for reproducible sequence, structure, MSA and mutation analysis, with optional ESM model adapters.

**Website**

Use the verified production web URL only after the web app and API are deployed and the health check succeeds. Until then, leave Website blank or link to the repository documentation. Do not add a placeholder URL.

**Suggested topics**

`bioinformatics` `computational-biology` `protein-analysis` `protein-language-models` `esm2` `esm` `fastapi` `nextjs` `3dmoljs` `python` `open-source` `msa`

Use `alphafold` only if the AlphaFold DB integration is maintained and clearly described as structure retrieval rather than a HelixHub folding model. Avoid `protein-folding` and `protein-design` unless those capabilities are implemented and validated.

**Social preview**

Create a 1200×630 image from an actual HelixHub screenshot and wordmark. Do not present an unverified UI mockup as a live product.

**Release checklist**

- Confirm CI is green on the exact commit.
- Confirm the API and web app deploy and health checks pass.
- Run database migrations against a disposable PostgreSQL database and a copy of the existing schema.
- Verify tenant isolation with two distinct API keys.
- Re-run the documented ProteinGym assay and attach the raw output, dataset checksum and environment lockfile.
- Tag the exact commit and publish release notes only after those checks.
