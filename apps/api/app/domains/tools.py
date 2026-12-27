"""Honest runtime probe for external bioinformatics CLI tools (inspired by BioBuntu tool registry)."""

from __future__ import annotations

import shutil
from typing import Any

TRACKED_TOOLS: tuple[dict[str, str], ...] = (
    {"name": "fastqc", "domain": "qc", "purpose": "Raw sequencing read quality control"},
    {"name": "samtools", "domain": "genomics", "purpose": "SAM/BAM/CRAM manipulation and indexing"},
    {"name": "bwa", "domain": "genomics", "purpose": "Short-read DNA alignment"},
    {"name": "minimap2", "domain": "genomics", "purpose": "Long-read DNA/RNA alignment"},
    {"name": "hisat2", "domain": "transcriptomics", "purpose": "Splice-aware RNA-seq alignment"},
    {"name": "gatk", "domain": "genomics", "purpose": "Variant discovery and calling"},
    {"name": "flye", "domain": "genomics", "purpose": "Long-read de novo genome assembly"},
    {"name": "hifiasm", "domain": "genomics", "purpose": "HiFi haplotype-resolved genome assembly"},
    {"name": "racon", "domain": "genomics", "purpose": "Consensus polishing module"},
    {"name": "quast", "domain": "genomics", "purpose": "Genome assembly contiguity evaluation"},
    {"name": "busco", "domain": "genomics", "purpose": "Evolutionary completeness assessment"},
)


def probe_installed_tools() -> dict[str, Any]:
    """Check host PATH for tracked bioinformatics binaries without executing untrusted shells."""
    items: list[dict[str, Any]] = []
    for entry in TRACKED_TOOLS:
        resolved = shutil.which(entry["name"])
        items.append(
            {
                **entry,
                "installed": resolved is not None,
                "path": resolved,
            }
        )
    installed_count = sum(1 for item in items if item["installed"])
    return {
        "installed_count": installed_count,
        "total_tracked": len(items),
        "items": items,
    }
