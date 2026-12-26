import { NextResponse } from "next/server";
import { store } from "@/lib/server/helix";

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  const job = store.tokenProbabilities.get(jobId);
  if (!job) {
    return NextResponse.json({ detail: "Token probability job not found" }, { status: 404 });
  }
  return NextResponse.json(job);
}
