import json
import httpx
import pytest

from helix.cli import main as cli_main
from helix.streaming import stream_alphafold_pdb, stream_proteingym_sample


SAMPLE_PDB = "HEADER    SAMPLE\nATOM      1  CA  MET A   1       0.000   0.000   0.000  1.00 92.50           C\nEND\n"


def test_stream_alphafold_pdb_returns_text_and_writes_file(tmp_path):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/files/AF-P04637-F1-model_v4.pdb"
        return httpx.Response(200, text=SAMPLE_PDB)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    try:
        text = stream_alphafold_pdb("p04637", client=client)
        assert "ATOM" in text
        out_file = tmp_path / "tp53.pdb"
        saved = stream_alphafold_pdb("P04637", output_path=out_file, client=client)
        assert saved == out_file
        assert out_file.read_text(encoding="utf-8") == SAMPLE_PDB
    finally:
        client.close()


def test_stream_alphafold_pdb_rejects_bad_accession():
    with pytest.raises(ValueError, match="Invalid UniProt"):
        stream_alphafold_pdb("not-a-valid-id!!")


def test_stream_proteingym_sample_respects_max_bytes():
    csv_data = "mutant,score\nM1A,0.5\nK2R,-1.2\n" * 100

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=csv_data)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    try:
        chunk = stream_proteingym_sample("https://example.org/assay.csv", max_bytes=64, client=client)
        assert len(chunk.encode("utf-8")) == 64
        assert chunk.startswith("mutant,score")
    finally:
        client.close()


def test_cli_validate_outputs_json(capsys):
    exit_code = cli_main(["validate", "mkwvtfisll"])
    assert exit_code == 0
    out = json.loads(capsys.readouterr().out)
    assert out["valid"] is True
    assert out["normalized_sequence"] == "MKWVTFISLL"
    assert len(out["sha256"]) == 64
