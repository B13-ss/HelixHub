"""Pangenome linearization & presence/absence analytics (MIT clean-room, Panache-compatible TSV/GFF3)."""

from __future__ import annotations

import hashlib
from typing import Any


REQUIRED_BASE_COLUMNS = (
    "#Chromosome",
    "FeatureStart",
    "FeatureStop",
    "Sequence_IUPAC_Plus",
    "SimilarBlocks",
    "Function",
)


def parse_gff_annotations(gff_text: str, *, max_features: int = 50_000) -> list[dict[str, Any]]:
    """Parse standard 9-column GFF3 annotations into structured records."""
    features: list[dict[str, Any]] = []
    for raw_line in gff_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) != 9:
            continue
        seqid, source, ftype, start_s, end_s, score, strand, phase, attrs_raw = parts
        try:
            start = int(start_s)
            end = int(end_s)
        except ValueError:
            continue
        attrs: dict[str, str] = {}
        for item in attrs_raw.split(";"):
            if "=" in item:
                k, v = item.split("=", 1)
                attrs[k.strip()] = v.strip()
        features.append(
            {
                "seqid": seqid,
                "source": source,
                "type": ftype,
                "start": start,
                "end": end,
                "length": max(0, end - start + 1),
                "score": None if score == "." else score,
                "strand": strand,
                "phase": phase,
                "id": attrs.get("ID"),
                "name": attrs.get("Name"),
                "parent": attrs.get("Parent"),
                "attributes": attrs,
            }
        )
        if len(features) >= max_features:
            break
    return features


def analyze_pangenome_tsv(
    tsv_text: str,
    *,
    gff_text: str | None = None,
    core_threshold: float = 0.95,
    max_blocks_returned: int = 500,
) -> dict[str, Any]:
    """Parse a Panache-compatible pangenome presence/absence TSV and summarize core/accessory/cloud blocks.

    Expected header:
        #Chromosome\\tFeatureStart\\tFeatureStop\\tSequence_IUPAC_Plus\\tSimilarBlocks\\tFunction\\t<Genome1>\\t<Genome2>...
    """
    if not (0.0 < core_threshold <= 1.0):
        raise ValueError("core_threshold must be in (0.0, 1.0].")
    lines = [ln.rstrip("\r\n") for ln in tsv_text.splitlines() if ln.strip()]
    if len(lines) < 2:
        raise ValueError("Pangenome TSV must contain a header line and at least one block row.")

    header = [col.strip() for col in lines[0].split("\t")]
    # Accept with or without leading '#' on Chromosome column
    normalized_first = header[0] if header[0].startswith("#") else f"#{header[0]}"
    header[0] = normalized_first
    if len(header) < 7 or tuple(header[:6]) != REQUIRED_BASE_COLUMNS:
        raise ValueError(
            "Invalid Panache TSV header. Expected first 6 columns: "
            + ", ".join(REQUIRED_BASE_COLUMNS)
            + ", followed by at least one genome column."
        )

    genomes = header[6:]
    n_genomes = len(genomes)
    genome_present_counts = [0] * n_genomes

    total_blocks = 0
    total_bp = 0
    core_blocks = 0
    accessory_blocks = 0
    singleton_blocks = 0
    chromosomes: set[str] = set()
    blocks: list[dict[str, Any]] = []

    for row_idx, raw_row in enumerate(lines[1:], start=2):
        if raw_row.startswith("#"):
            continue
        cols = raw_row.split("\t")
        if len(cols) < 6 + n_genomes:
            raise ValueError(
                f"Malformed TSV row at line {row_idx}: expected {6 + n_genomes} columns, got {len(cols)}."
            )
        chrom = cols[0].strip()
        try:
            start = int(cols[1].strip())
            stop = int(cols[2].strip())
        except ValueError as exc:
            raise ValueError(f"Invalid FeatureStart/FeatureStop integer at line {row_idx}.") from exc
        if stop < start:
            raise ValueError(f"FeatureStop ({stop}) < FeatureStart ({start}) at line {row_idx}.")

        seq = cols[3].strip()
        similar_raw = cols[4].strip()
        func = cols[5].strip()
        presence: list[int] = []
        for g_idx in range(n_genomes):
            val = cols[6 + g_idx].strip()
            try:
                num = int(val)
            except ValueError as exc:
                raise ValueError(
                    f"Non-integer presence/absence value '{val}' for genome '{genomes[g_idx]}' at line {row_idx}."
                ) from exc
            is_present = 1 if num > 0 else 0
            presence.append(is_present)
            genome_present_counts[g_idx] += is_present

        present_count = sum(presence)
        fraction = present_count / n_genomes if n_genomes else 0.0
        if present_count == 1:
            category = "singleton"
            singleton_blocks += 1
        elif fraction >= core_threshold:
            category = "core"
            core_blocks += 1
        else:
            category = "accessory"
            accessory_blocks += 1

        total_blocks += 1
        block_len = max(0, stop - start)
        total_bp += block_len
        chromosomes.add(chrom)

        if len(blocks) < max_blocks_returned:
            blocks.append(
                {
                    "chromosome": chrom,
                    "start": start,
                    "stop": stop,
                    "length": block_len,
                    "sequence_length": len(seq),
                    "similar_blocks_count": 0 if similar_raw in ("", ".") else len(similar_raw.split(";")),
                    "function": func,
                    "present_count": present_count,
                    "presence_fraction": round(fraction, 4),
                    "category": category,
                    "presence": presence,
                }
            )

    if total_blocks == 0:
        raise ValueError("Pangenome TSV contained no data rows.")

    annotations = parse_gff_annotations(gff_text) if gff_text else []
    digest = hashlib.sha256(tsv_text.encode("utf-8")).hexdigest()

    return {
        "evidence_category": "deterministic_computation",
        "input_sha256": digest,
        "core_threshold": core_threshold,
        "summary": {
            "total_blocks": total_blocks,
            "total_span_bp": total_bp,
            "genome_count": n_genomes,
            "chromosomes": sorted(chromosomes),
            "core_blocks": core_blocks,
            "accessory_blocks": accessory_blocks,
            "singleton_blocks": singleton_blocks,
            "core_fraction": round(core_blocks / total_blocks, 4),
            "accessory_fraction": round(accessory_blocks / total_blocks, 4),
            "singleton_fraction": round(singleton_blocks / total_blocks, 4),
        },
        "genomes": [
            {
                "name": genomes[i],
                "present_blocks": genome_present_counts[i],
                "presence_fraction": round(genome_present_counts[i] / total_blocks, 4),
            }
            for i in range(n_genomes)
        ],
        "blocks_returned": len(blocks),
        "blocks_truncated": total_blocks > len(blocks),
        "blocks": blocks,
        "annotations_count": len(annotations),
        "annotations_preview": annotations[:100],
        "limitations": [
            "Summary classifies blocks strictly by presence/absence across input genome columns.",
            "Linearized block order reflects input TSV coordinates, not a full graph assembly.",
        ],
    }
