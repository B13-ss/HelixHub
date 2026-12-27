const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export type Model = {
  id: string;
  name: string;
  family: string;
  task: string;
  provider: string;
  status: string;
  description: string;
  license_review_required: boolean;
};

export type SequenceValidationResult = {
  valid: boolean;
  length: number;
  sha256: string;
  normalized_sequence: string;
  invalid_symbols: string[];
  ambiguous_symbols: string[];
  message: string;
};

export type ProvenanceBlock = {
  model_id: string;
  model_revision: string;
  transformers_version: string;
  torch_version: string;
  device: string;
  seed: number;
  execution_ms: number;
};

export type MutationScore = {
  position: number;
  wildtype: string;
  mutant: string;
  label: string;
  wt_log_prob: number;
  mt_log_prob: number;
  delta_log_prob: number;
  fitness_class: "deleterious" | "neutral" | "beneficial";
};

export type TokenProbabilityHeatmapResult = {
  id: string;
  status: "queued" | "running" | "completed" | "succeeded" | "failed";
  model_id: string;
  sequence_sha256: string;
  length: number;
  alphabet: string[];
  positions: number[] | null;
  matrix: number[][] | null;
  artifact_uri: string | null;
  biophysics?: BiophysicsProfile | null;
  provenance?: ProvenanceBlock | null;
  adapter_configured: boolean;
  message: string;
};

export type MutationDelta = {
  position: number;
  wildtype: string;
  mutant: string;
  label: string;
  delta_mw_da: number;
  delta_hydropathy: number;
  delta_charge_ph7: number;
  polarity_change: string;
  volume_class_change: string;
  blosum62_score?: number;
  note: string;
};

export type BiophysicsProfile = {
  length: number;
  standard_residue_count: number;
  molecular_weight_da: number;
  isoelectric_point: number;
  net_charge_ph7: number;
  gravy: number;
  aromaticity: number;
  helix_fraction: number;
  sheet_fraction: number;
  turn_fraction: number;
  source: string;
  mutation_deltas?: MutationDelta[] | null;
};

export type MsaCacheLookupResult = {
  sequence_sha256: string;
  database_bundle: string;
  cache_hit: boolean;
  format: "a3m" | "sto" | "fasta" | null;
  depth: number | null;
  size_bytes: number | null;
  artifact_uri: string | null;
  presigned_url: string | null;
  created_at: string | null;
  message: string;
};

export type PointMutation = {
  position: number;
  wildtype: string;
  mutant: string;
};

export type MutagenesisOutput = "logits" | "metrics" | "embedding";

export type MutagenesisJobPayload = {
  sequence: string;
  model_id?: string;
  mutations: PointMutation[];
  outputs?: MutagenesisOutput[];
};

export type MutagenesisJobResult = {
  id: string;
  status: "queued" | "running" | "completed" | "succeeded" | "failed";
  model_id: string;
  sequence_sha256: string;
  length: number;
  mutations: PointMutation[];
  outputs: MutagenesisOutput[];
  mutation_scores?: MutationScore[] | null;
  artifact_uri: string | null;
  biophysics?: BiophysicsProfile | null;
  provenance?: ProvenanceBlock | null;
  adapter_configured: boolean;
  message: string;
};

export type EmbeddingPooling = "mean" | "cls" | "per_residue";

export type EmbeddingJobPayload = {
  sequence: string;
  model_id?: string;
  layers?: number[];
  pooling?: EmbeddingPooling;
  include_projection?: boolean;
};

export type EmbeddingProjectionPoint = {
  label: string;
  x: number;
  y: number;
  group?: string | null;
};

export type EmbeddingJobResult = {
  id: string;
  status: "queued" | "running" | "completed" | "succeeded" | "failed";
  model_id: string;
  sequence_sha256: string;
  length: number;
  layers: number[];
  pooling: EmbeddingPooling;
  include_projection: boolean;
  artifact_uri: string | null;
  shape: number[] | null;
  projection: EmbeddingProjectionPoint[] | null;
  biophysics?: BiophysicsProfile | null;
  provenance?: ProvenanceBlock | null;
  adapter_configured: boolean;
  message: string;
};

function apiHeaders(apiKey?: string, json = true): HeadersInit {
  const headers: Record<string, string> = {};
  if (json) headers["Content-Type"] = "application/json";
  if (apiKey?.trim()) headers["X-API-Key"] = apiKey.trim();
  return headers;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`API error (${response.status}): ${body || response.statusText}`);
  }
  return response.json() as Promise<T>;
}

export async function getModels(): Promise<Model[]> {
  try {
    const response = await fetch(`${API_URL}/api/v1/models`, { cache: "no-store" });
    if (!response.ok) return [];
    const data = await response.json();
    return data.items ?? [];
  } catch {
    return [];
  }
}

export async function validateSequence(
  sequence: string,
  sequenceId?: string,
  apiKey?: string,
): Promise<SequenceValidationResult> {
  const response = await fetch(`${API_URL}/api/v1/sequences/validate`, {
    method: "POST",
    headers: apiHeaders(apiKey),
    body: JSON.stringify({ sequence, sequence_id: sequenceId ?? null }),
  });
  return parseJsonOrThrow<SequenceValidationResult>(response);
}

export async function lookupMsaCache(
  sha256: string,
  bundle = "uniref90_mgnify_pdb",
  apiKey?: string,
): Promise<MsaCacheLookupResult> {
  const qs = new URLSearchParams({ database_bundle: bundle }).toString();
  const response = await fetch(`${API_URL}/api/v1/msa/cache/${encodeURIComponent(sha256)}?${qs}`, {
    headers: apiHeaders(apiKey, false),
    cache: "no-store",
  });
  return parseJsonOrThrow<MsaCacheLookupResult>(response);
}

export async function uploadMsaArtifact(
  sha256: string,
  file: File,
  bundle = "uniref90_mgnify_pdb",
  apiKey?: string,
): Promise<MsaCacheLookupResult> {
  const qs = new URLSearchParams({ database_bundle: bundle }).toString();
  const form = new FormData();
  form.append("file", file);
  const headers = apiHeaders(apiKey, false);
  const response = await fetch(
    `${API_URL}/api/v1/msa/cache/${encodeURIComponent(sha256)}/upload?${qs}`,
    { method: "POST", headers, body: form },
  );
  return parseJsonOrThrow<MsaCacheLookupResult>(response);
}

export async function queueMutagenesisJob(
  payload: MutagenesisJobPayload,
  apiKey?: string,
): Promise<MutagenesisJobResult> {
  const response = await fetch(`${API_URL}/api/v1/mutagenesis`, {
    method: "POST",
    headers: apiHeaders(apiKey),
    body: JSON.stringify({
      sequence: payload.sequence,
      model_id: payload.model_id ?? "esm2_t33_650M_UR50D",
      mutations: payload.mutations,
      outputs: payload.outputs ?? ["logits", "metrics"],
    }),
  });
  return parseJsonOrThrow<MutagenesisJobResult>(response);
}

export async function getMutagenesisJob(jobId: string, apiKey?: string): Promise<MutagenesisJobResult> {
  const response = await fetch(`${API_URL}/api/v1/mutagenesis/${encodeURIComponent(jobId)}`, {
    headers: apiHeaders(apiKey, false),
    cache: "no-store",
  });
  return parseJsonOrThrow<MutagenesisJobResult>(response);
}

export async function queueEmbeddingJob(
  payload: EmbeddingJobPayload,
  apiKey?: string,
): Promise<EmbeddingJobResult> {
  const response = await fetch(`${API_URL}/api/v1/embeddings`, {
    method: "POST",
    headers: apiHeaders(apiKey),
    body: JSON.stringify({
      sequence: payload.sequence,
      model_id: payload.model_id ?? "esm2_t33_650M_UR50D",
      layers: payload.layers ?? [-1],
      pooling: payload.pooling ?? "mean",
      include_projection: payload.include_projection ?? true,
    }),
  });
  return parseJsonOrThrow<EmbeddingJobResult>(response);
}

export async function fetchAlphaFoldPdb(uniprotId: string, apiKey?: string): Promise<string> {
  const response = await fetch(
    `${API_URL}/api/v1/structures/alphafold/${encodeURIComponent(uniprotId.trim().toUpperCase())}`,
    { headers: apiHeaders(apiKey, false), cache: "no-store" },
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Structure fetch failed (${response.status}): ${body}`);
  }
  return response.text();
}

export async function queueTokenProbabilityJob(
  sequence: string,
  modelId = "esm2-t6-8m",
  temperature = 1.0,
  apiKey?: string,
): Promise<TokenProbabilityHeatmapResult> {
  const response = await fetch(`${API_URL}/api/v1/token-probabilities`, {
    method: "POST",
    headers: apiHeaders(apiKey),
    body: JSON.stringify({ sequence, model_id: modelId, temperature }),
  });
  return parseJsonOrThrow<TokenProbabilityHeatmapResult>(response);
}

export async function getTokenProbabilityJob(
  jobId: string,
  apiKey?: string,
): Promise<TokenProbabilityHeatmapResult> {
  const response = await fetch(
    `${API_URL}/api/v1/token-probabilities/${encodeURIComponent(jobId)}`,
    { headers: apiHeaders(apiKey, false), cache: "no-store" },
  );
  return parseJsonOrThrow<TokenProbabilityHeatmapResult>(response);
}
