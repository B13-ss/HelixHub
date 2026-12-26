import { NextResponse } from "next/server";
import {
  computeBiophysics,
  computeMutationDeltas,
  newJobId,
  store,
  validateProteinSequence,
  type PointMutationInput,
} from "@/lib/server/helix";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const sequence = typeof body?.sequence === "string" ? body.sequence : "";
    const modelId = typeof body?.model_id === "string" ? body.model_id : "esm2_t33_650M_UR50D";
    const mutations: PointMutationInput[] = Array.isArray(body?.mutations) ? body.mutations : [];
    const outputs: string[] = Array.isArray(body?.outputs) ? body.outputs : ["logits", "metrics"];

    const val = validateProteinSequence(sequence);
    if (!val.valid) {
      return NextResponse.json({ detail: val.message }, { status: 422 });
    }
    if (mutations.length === 0) {
      return NextResponse.json({ detail: "At least one point mutation is required." }, { status: 422 });
    }

    const biophysics = computeBiophysics(val.normalized_sequence);
    const mutationDeltas = computeMutationDeltas(val.normalized_sequence, mutations);
    const id = newJobId();

    const job = {
      id,
      status: "completed",
      model_id: modelId,
      sequence_sha256: val.sha256,
      length: val.length,
      mutations: mutations.map((m) => ({
        position: Math.trunc(Number(m.position)),
        wildtype: String(m.wildtype).toUpperCase(),
        mutant: String(m.mutant).toUpperCase(),
      })),
      outputs,
      mutation_scores: null,
      artifact_uri: null,
      biophysics: {
        ...biophysics,
        mutation_deltas: mutationDeltas,
      },
      provenance: null,
      adapter_configured: false,
      message:
        "Deterministic biophysics and mutation deltas computed. Neural ESM logits unavailable (adapter_configured=false; no synthetic scores generated).",
    };

    store.mutagenesis.set(id, job);
    return NextResponse.json(job, { status: 202 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid mutagenesis request.";
    return NextResponse.json({ detail: msg }, { status: 422 });
  }
}
