/**
 * Unified typed client connecting HelixHub Studio (React + Vite) to the
 * authoritative FastAPI backend (apps/api v1.5.1 — Vertical AI edition).
 *
 * Vertical AI discovery, deterministic recommendations, and real engines.
 */

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export interface TrainingRow {
  sequence?: string;
  wt_seq?: string;
  mutation?: string;
  target?: number | string | null;
  uniprot_id?: string;
  parent_sequence?: string;
  sequence_identity_cluster?: string;
}

export interface TrainingJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'unavailable';
  trainer_id: string;
  message: string;
  error_message?: string | null;
  history: Array<{ epoch: number; train_loss: number; validation_loss: number }>;
  metrics?: Record<string, unknown> | null;
  provenance?: Record<string, unknown> | null;
  artifact_sha256?: string | null;
  evidence_class: string;
}

export interface TrainerStatus {
  id: string;
  available: boolean;
  status: 'available' | 'unavailable';
  missing_requirements: string[];
  evidence_class?: string;
}

export interface DatasetValidation {
  valid: boolean;
  row_count: number;
  dataset_sha256: string;
  dataset_kind: 'sequence' | 'mutation' | null;
  issues: string[];
  duplicate_rows: number;
  class_balance: Record<string, number>;
  suggested_split: string;
}

function buildHeaders(apiKey?: string, hasJson = true): HeadersInit {
  const headers: Record<string, string> = {};
  if (hasJson) headers['Content-Type'] = 'application/json';
  if (apiKey?.trim()) headers['X-API-Key'] = apiKey.trim();
  return headers;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const resp = await fetch(`${BASE_URL}${path}`, options);
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`HelixHub API (${resp.status}): ${text || resp.statusText}`);
  }
  return (await resp.json()) as T;
}

export const helixApi = {
  health: () => requestJson<{ status: string; service: string; version: string }>('/health'),

  runtimeHardware: () => requestJson<Record<string, unknown>>('/api/v1/runtime/hardware'),

  runtimeTools: () =>
    requestJson<{ installed_count: number; total_tracked: number; items: Array<Record<string, unknown>> }>(
      '/api/v1/runtime/tools',
    ),

  listModels: () =>
    requestJson<{ count: number; items: Array<Record<string, unknown>> }>('/api/v1/models'),

  verticalDomains: () =>
    requestJson<{ count: number; items: Array<Record<string, unknown>> }>('/api/v1/vertical-ai/domains'),

  verticalModels: (params?: { domain?: string; task?: string; cpu_compatible?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.domain) qs.set('domain', params.domain);
    if (params?.task) qs.set('task', params.task);
    if (params?.cpu_compatible !== undefined) qs.set('cpu_compatible', String(params.cpu_compatible));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ count: number; items: Array<Record<string, unknown>> }>(
      `/api/v1/vertical-ai/models${suffix}`,
    );
  },

  recommendVerticalModels: (payload: {
    task: string;
    has_gpu?: boolean;
    allow_license_review?: boolean;
  }) =>
    requestJson<{ count: number; recommendation_engine: string; items: Array<Record<string, unknown>> }>(
      '/api/v1/vertical-ai/recommend',
      {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(payload),
      },
    ),

  listWorkflowTemplates: () =>
    requestJson<{ count: number; items: Array<Record<string, unknown>> }>('/api/v1/workflows/templates'),

  runWorkflow: (
    payload: { template_id?: string; inputs?: Record<string, unknown>; dry_run?: boolean },
    apiKey?: string,
  ) =>
    requestJson<Record<string, unknown>>('/api/v1/workflows/run', {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(payload),
    }),

  analyzePangenome: (
    payload: { tsv_text: string; gff_text?: string | null; core_threshold?: number },
    apiKey?: string,
  ) =>
    requestJson<Record<string, unknown>>('/api/v1/domains/pangenome/analyze', {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(payload),
    }),

  fetchAlphaFoldPdb: async (uniprotId: string, apiKey?: string): Promise<string> => {
    const resp = await fetch(
      `${BASE_URL}/api/v1/structures/alphafold/${encodeURIComponent(uniprotId.trim().toUpperCase())}`,
      { headers: buildHeaders(apiKey, false) },
    );
    if (!resp.ok) {
      throw new Error(`AlphaFold fetch failed (${resp.status})`);
    }
    return resp.text();
  },

  trainingTrainers: (apiKey?: string) =>
    requestJson<{ items: TrainerStatus[]; evidence_class: string }>('/api/v1/training/trainers', {
      headers: buildHeaders(apiKey, false),
    }),

  validateTrainingFile: async (file: File, apiKey?: string): Promise<DatasetValidation> => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch(`${BASE_URL}/api/v1/training/datasets/validate`, {
      method: 'POST',
      headers: buildHeaders(apiKey, false),
      body: form,
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`HelixHub API (${resp.status}): ${text || resp.statusText}`);
    }
    return (await resp.json()) as DatasetValidation;
  },

  createTrainingJob: (payload: {
    dataset: { name: string; rows: TrainingRow[] };
    config: {
      task: 'regression' | 'classification';
      trainer_id: string;
      split: {
        strategy: 'random' | 'group';
        seed: number;
        group_column?: string | null;
      };
      l2: number;
      epochs: number;
      learning_rate: number;
    };
  }, apiKey?: string) =>
    requestJson<TrainingJob>('/api/v1/training/jobs', {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(payload),
    }),

  trainingJob: (jobId: string, apiKey?: string) =>
    requestJson<TrainingJob>(`/api/v1/training/jobs/${encodeURIComponent(jobId)}`, {
      headers: buildHeaders(apiKey, false),
    }),

  trainingModels: (apiKey?: string) =>
    requestJson<{ items: TrainingJob[] }>('/api/v1/training/models', {
      headers: buildHeaders(apiKey, false),
    }),

  predictWithTrainingModel: (modelId: string, items: TrainingRow[], apiKey?: string) =>
    requestJson<{
      model_id: string;
      predictions: Array<{ prediction: number; out_of_distribution: boolean; warnings: string[] }>;
      evidence_class: string;
    }>(`/api/v1/training/models/${encodeURIComponent(modelId)}/predict`, {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify({ items }),
    }),
};
