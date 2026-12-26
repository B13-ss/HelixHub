import { NextResponse } from "next/server";
import { store } from "@/lib/server/helix";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  const job = store.mutagenesis.get(jobId);
  if (!job) {
    return NextResponse.json({ detail: "Mutagenesis job not found" }, { status: 404 });
  }
  return NextResponse.json(job);
}
