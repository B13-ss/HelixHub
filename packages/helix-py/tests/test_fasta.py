import pytest
from helix import FastaFormatError, parse_fasta, validate_protein_sequence


def test_parse_multiline_fasta():
    records = parse_fasta(">sp|P123|sample protein\nacde\nFGH\n>second\nMKW")
    assert len(records) == 2
    assert records[0].id == "sp|P123|sample"
    assert records[0].sequence == "ACDEFGH"
    assert records[1].length == 3


def test_reject_sequence_before_header():
    with pytest.raises(FastaFormatError):
        parse_fasta("ACDEFG")


def test_validate_invalid_symbol():
    result = validate_protein_sequence("ACD*EF")
    assert result.valid is False
    assert result.invalid_symbols == ("*",)
