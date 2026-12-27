/**
 * Unified typed client connecting HelixHub Studio (React + Vite) to the
 * authoritative FastAPI backend (apps/api v1.5.1 — Vertical AI edition).
 *
 * Generic LLM Copilot endpoints have been removed in favor of specialized
 * Vertical AI discovery, deterministic recommendations, and real engines.
 */

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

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
};
