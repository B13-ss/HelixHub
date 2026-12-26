import { NextResponse } from "next/server";
import {
  STANDARD_AA_LIST,
  computeBiophysics,
  newJobId,
  store,
  validateProteinSequence,
} from "@/lib/server/helix";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sequence = typeof body?.sequence === "string" ? body.sequence : "";
    const modelId = typeof body?.model_id === "string" ? body.model_id : "esm2-t6-8m";

    const val = validateProteinSequence(sequence);
    if (!val.valid) {
      return NextResponse.json({ detail: val.message }, { status: 422 });
    }

    const biophysics = computeBiophysics(val.normalized_sequence);
    const id = newJobId();

    const job = {
      id,
      status: "completed",
      model_id: modelId,
      sequence_sha256: val.sha256,
      length: val.length,
      alphabet: STANDARD_AA_LIST,
      positions: null,
      matrix: null,
      artifact_uri: null,
      biophysics,
      provenance: null,
      adapter_configured: false,
      message:
        "Deterministic biophysics computed. Masked-LM token probabilities unavailable (adapter_configured=false; no synthetic matrix generated).",
    };

    store.tokenProbabilities.set(id, job);
    return NextResponse.json(job, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid token-probabilities request.";
    return NextResponse.json({ detail: msg }, { status: 422 });
  }
}
