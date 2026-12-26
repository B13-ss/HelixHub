from __future__ import annotations

import re
from pathlib import Path
import httpx

UNIPROT_RE = re.compile(r"^[A-Z0-9]{6,10}$")


def stream_alphafold_pdb(
    uniprot_id: str,
    output_path: str | Path | None = None,
    *,
    timeout: float = 30.0,
    client: httpx.Client | None = None,
) -> str | Path:
    """Stream a real PDB structure from AlphaFold DB v4 using HTTP streaming."""
    accession = uniprot_id.strip().upper()
    if not UNIPROT_RE.match(accession):
        raise ValueError(f"Invalid UniProt accession: {uniprot_id!r}")

    url = f"https://alphafold.ebi.ac.uk/files/AF-{accession}-F1-model_v4.pdb"
    owns_client = client is None
    http = client or httpx.Client(timeout=timeout)
    try:
        with http.stream("GET", url) as response:
            response.raise_for_status()
            if output_path is not None:
                dest = Path(output_path)
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open("wb") as fh:
                    for chunk in response.iter_bytes():
                        fh.write(chunk)
                return dest
            chunks: list[bytes] = []
            for chunk in response.iter_bytes():
                chunks.append(chunk)
            return b"".join(chunks).decode("utf-8")
    finally:
        if owns_client:
            http.close()


def stream_proteingym_sample(
    assay_url: str,
    max_bytes: int = 1_048_576,
    *,
    timeout: float = 30.0,
    client: httpx.Client | None = None,
) -> str:
    """Stream a bounded prefix of a public ProteinGym CSV/TSV assay without downloading full archives."""
    if not assay_url.startswith(("http://", "https://")):
        raise ValueError("assay_url must be an HTTP(S) URL.")
    if max_bytes < 1:
        raise ValueError("max_bytes must be positive.")

    owns_client = client is None
    http = client or httpx.Client(timeout=timeout)
    collected = bytearray()
    try:
        with http.stream("GET", assay_url) as response:
            response.raise_for_status()
            for chunk in response.iter_bytes():
                remaining = max_bytes - len(collected)
                if remaining <= 0:
                    break
                collected.extend(chunk[:remaining])
                if len(collected) >= max_bytes:
                    break
        return collected.decode("utf-8", errors="replace")
    finally:
        if owns_client:
            http.close()
