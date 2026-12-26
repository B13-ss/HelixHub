# helix-py

Lightweight Python SDK and CLI for **HelixHub** — protein sequence validation, SHA-256 MSA cache lookup, in-silico mutagenesis job pre-validation, and HTTP streaming from the AlphaFold Protein Structure Database.

## Installation

```bash
pip install helix-py
```

## CLI Quickstart

```bash
# Validate a raw sequence or FASTA file (JSON output with SHA-256 digest)
helix validate MKWVTFISLLFLFSSAYS
helix validate proteins.fasta

# Query a HelixHub instance for a cached MSA alignment
helix msa-check MKWVTFISLLFLFSSAYS --bundle uniref90_mgnify_pdb --api-url http://localhost:8000

# Stream a real PDB structure from AlphaFold DB v4
helix fetch-pdb P04637 --out tp53.pdb
```

## Python SDK Quickstart

```python
from helix import HelixClient, parse_fasta, stream_alphafold_pdb, validate_protein_sequence

val = validate_protein_sequence("MKWVTFISLLFLFSSAYS")
print(val.valid, val.sha256)

pdb_text = stream_alphafold_pdb("P04637")

with HelixClient("http://localhost:8000", api_key="optional-upload-key") as client:
    print(client.check_msa_cache("MKWVTFISLLFLFSSAYS"))
    job = client.submit_mutagenesis(
        "MKWVTFISLLFLFSSAYS",
        [{"position": 2, "wildtype": "K", "mutant": "D"}],
    )
    print(job["status"], job["adapter_configured"])
```

## Publishing to PyPI

```bash
python -m build
twine upload dist/*
```
