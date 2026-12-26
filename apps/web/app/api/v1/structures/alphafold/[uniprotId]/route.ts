import { NextResponse } from "next/server";

const UNIPROT_RE = /^[A-Z0-9]{6,10}$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ uniprotId: string }> },
) {
  const { uniprotId } = await context.params;
  const accession = uniprotId.trim().toUpperCase();
  if (!UNIPROT_RE.test(accession)) {
    return NextResponse.json(
      { detail: `Invalid UniProt accession: ${accession}` },
      { status: 422 },
    );
  }

  const url = `https://alphafold.ebi.ac.uk/files/AF-${accession}-F1-model_v4.pdb`;
  try {
    const resp = await fetch(url, { cache: "no-store" });
    if (resp.status === 404) {
      return NextResponse.json(
        { detail: `No AlphaFold DB v4 structure found for ${accession}.` },
        { status: 404 },
      );
    }
    if (!resp.ok) {
      return NextResponse.json(
        { detail: `AlphaFold DB returned status ${resp.status}.` },
        { status: 502 },
      );
    }
    const pdbText = await resp.text();
    return new NextResponse(pdbText, {
      status: 200,
      headers: { "Content-Type": "chemical/x-pdb" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown network error";
    return NextResponse.json(
      { detail: `AlphaFold DB fetch failed: ${msg}` },
      { status: 502 },
    );
  }
}
