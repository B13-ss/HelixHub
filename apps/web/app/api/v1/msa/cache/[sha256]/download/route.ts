import { NextResponse } from "next/server";
import { isValidSha256, msaCacheKey, store } from "@/lib/server/helix";

export async function GET(
  request: Request,
  context: { params: Promise<{ sha256: string }> },
) {
  const { sha256 } = await context.params;
  if (!isValidSha256(sha256)) {
    return NextResponse.json({ detail: "Invalid SHA-256 hex digest." }, { status: 422 });
  }
  const url = new URL(request.url);
  const bundle = (url.searchParams.get("database_bundle") ?? "uniref90_mgnify_pdb").trim() || "uniref90_mgnify_pdb";
  const digest = sha256.trim().toLowerCase();
  const entry = store.msa.get(msaCacheKey(digest, bundle));
  if (!entry) {
    return NextResponse.json({ detail: "MSA artifact not found." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(entry.content), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${entry.filename.replace(/["\r\n]/g, "_")}"`,
    },
  });
}
