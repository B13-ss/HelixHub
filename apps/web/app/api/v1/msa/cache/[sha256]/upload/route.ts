import { NextResponse } from "next/server";
import {
  detectMsaFormat,
  estimateMsaDepth,
  isValidSha256,
  msaCacheKey,
  store,
  verifyUploadApiKey,
} from "@/lib/server/helix";

export async function POST(
  request: Request,
  context: { params: Promise<{ sha256: string }> },
) {
  if (!verifyUploadApiKey(request.headers.get("x-api-key"))) {
    return NextResponse.json(
      { detail: "Missing or invalid X-API-Key header for MSA upload." },
      { status: 401 },
    );
  }
  const { sha256 } = await context.params;
  if (!isValidSha256(sha256)) {
    return NextResponse.json({ detail: "Invalid SHA-256 hex digest." }, { status: 422 });
  }
  const url = new URL(request.url);
  const bundle = (url.searchParams.get("database_bundle") ?? "uniref90_mgnify_pdb").trim() || "uniref90_mgnify_pdb";
  const digest = sha256.trim().toLowerCase();

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "Missing file field in multipart upload." }, { status: 422 });
    }
    const arrayBuffer = await file.arrayBuffer();
    const content = Buffer.from(arrayBuffer);
    const filename = file.name || "alignment.a3m";
    const format = detectMsaFormat(filename);
    const depth = estimateMsaDepth(content.toString("utf8"), format);
    const createdAt = new Date().toISOString();

    store.msa.set(msaCacheKey(digest, bundle), {
      sequence_sha256: digest,
      database_bundle: bundle,
      format,
      depth,
      size_bytes: content.byteLength,
      content,
      filename,
      created_at: createdAt,
    });

    const downloadUrl = `/api/v1/msa/cache/${encodeURIComponent(digest)}/download?database_bundle=${encodeURIComponent(bundle)}`;
    return NextResponse.json(
      {
        sequence_sha256: digest,
        database_bundle: bundle,
        cache_hit: true,
        format,
        depth,
        size_bytes: content.byteLength,
        artifact_uri: `memory://helixhub-msa/${digest}/${bundle}/${filename}`,
        presigned_url: downloadUrl,
        created_at: createdAt,
        message: `Stored ${format.toUpperCase()} artifact (${depth} sequences, ${content.byteLength} bytes) in session memory.`,
      },
      { status: 201 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ detail: msg }, { status: 422 });
  }
}
