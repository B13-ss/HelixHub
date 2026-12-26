from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .client import HelixClient
from .fasta import read_fasta
from .sequence import validate_protein_sequence
from .streaming import stream_alphafold_pdb


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="helix",
        description="HelixHub CLI for sequence validation, MSA cache lookup, and structure streaming.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_val = sub.add_parser("validate", help="Validate a protein sequence or FASTA file.")
    p_val.add_argument("target", help="Raw amino-acid sequence or path to a FASTA file.")

    p_msa = sub.add_parser("msa-check", help="Check SHA-256 MSA cache status via HelixHub API.")
    p_msa.add_argument("sequence", help="Raw amino-acid sequence.")
    p_msa.add_argument("--bundle", default="uniref90_mgnify_pdb", help="MSA database bundle name.")
    p_msa.add_argument("--api-url", default="http://localhost:8000", help="HelixHub API base URL.")

    p_pdb = sub.add_parser("fetch-pdb", help="Stream a real PDB structure from AlphaFold DB v4.")
    p_pdb.add_argument("uniprot_id", help="UniProt accession (e.g. P04637).")
    p_pdb.add_argument("--out", help="Optional output .pdb file path.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if args.command == "validate":
        candidate = Path(args.target)
        if candidate.is_file():
            records = read_fasta(candidate)
            payload = [
                {"id": r.id, **validate_protein_sequence(r.sequence).to_dict()}
                for r in records
            ]
        else:
            payload = validate_protein_sequence(args.target).to_dict()
        print(json.dumps(payload, indent=2))
        return 0

    if args.command == "msa-check":
        with HelixClient(args.api_url) as client:
            payload = client.check_msa_cache(args.sequence, database_bundle=args.bundle)
        print(json.dumps(payload, indent=2))
        return 0

    if args.command == "fetch-pdb":
        result = stream_alphafold_pdb(args.uniprot_id, output_path=args.out)
        if isinstance(result, Path):
            print(f"Saved AlphaFold PDB to {result}")
        else:
            sys.stdout.write(result)
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
