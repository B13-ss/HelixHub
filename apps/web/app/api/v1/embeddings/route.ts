import { NextResponse } from "next/server";
import {
  computeBiophysics,
  newJobId,
  store,
  validateProteinSequence,
} from "@/lib/server/helix";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sequence = typeof body?.sequence === "string" ? body.sequence : "";
    const modelId = typeof body?.model_id === "string" ? body.model_id : "esm2_t33_650M_UR50D";
    const layers = Array.isArray(body?.layers) ? body.layers : [-1];
    const pooling = typeof body?.pooling === "string" ? body.pooling : "mean";
    const includeProjection = Boolean(body?.include_projection ?? true);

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
      layers,
      pooling,
      include_projection: includeProjection,
      artifact_uri: null,
      shape: null,
      projection: null,
      biophysics,
      provenance: null,
      adapter_configured: false,
      message:
        "Deterministic biophysics computed. Neural embeddings unavailable (adapter_configured=false; no synthetic vectors generated).",
    };

    store.embeddings.set(id, job);
    return NextResponse.json(job, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid embedding request.";
    return NextResponse.json({ detail: msg }, { status: 422 });
  }
}
