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
    return NextResponse.json({
      sequence_sha256: digest,
      database_bundle: bundle,
      cache_hit: false,
      format: null,
      depth: null,
      size_bytes: null,
      artifact_uri: null,
      presigned_url: null,
      created_at: null,
      message: "No cached MSA artifact found for this SHA-256 and database bundle. Upload one below (in-memory session cache).",
    });
  }

  const downloadUrl = `/api/v1/msa/cache/${encodeURIComponent(digest)}/download?database_bundle=${encodeURIComponent(bundle)}`;
  return NextResponse.json({
    sequence_sha256: entry.sequence_sha256,
    database_bundle: entry.database_bundle,
    cache_hit: true,
    format: entry.format,
    depth: entry.depth,
    size_bytes: entry.size_bytes,
    artifact_uri: `memory://helixhub-msa/${digest}/${bundle}/${entry.filename}`,
    presigned_url: downloadUrl,
    created_at: entry.created_at,
    message: `Cache hit (${entry.format.toUpperCase()}, ${entry.depth} sequences, ${entry.size_bytes} bytes).`,
  });
}
