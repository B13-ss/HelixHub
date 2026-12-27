import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { helixApi } from '../lib/helixApi';

interface VerticalDomainSummary {
  domain: string;
  model_count: number;
  implemented_optional_count: number;
  cpu_compatible_count: number;
  tasks: string[];
}

interface VerticalModel {
  model_id: string;
  name: string;
  domain: string;
  family: string;
  primary_task: string;
  supported_tasks: string[];
  provider: string;
  repo_or_source: string;
  license: string;
  license_review_required: boolean;
  cpu_compatible: boolean;
  recommended_hardware: string;
  parameter_count: string;
  input_modalities: string[];
  output_modalities: string[];
  limitations: string[];
  adapter_status: string;
  runtime_status: string;
}

const RECOMMEND_TASKS = [
  'mutation_scoring',
  'protein_embedding',
  'structure_prediction',
  'inverse_folding',
  'dna_variant_effect',
  'single_cell_annotation',
  'ligand_docking',
];

function statusBadge(status: string) {
  if (status === 'ready') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> ready
      </span>
    );
  }
  if (status === 'configured_unverified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
        <AlertCircle className="h-3 w-3" /> configured_unverified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-600/70 bg-zinc-800/80 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
      weights_not_mounted
    </span>
  );
}

export function VerticalAIView() {
  const [domains, setDomains] = useState<VerticalDomainSummary[]>([]);
  const [models, setModels] = useState<VerticalModel[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [cpuOnly, setCpuOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [recTask, setRecTask] = useState<string>('mutation_scoring');
  const [hasGpu, setHasGpu] = useState<boolean>(false);
  const [allowLicenseReview, setAllowLicenseReview] = useState<boolean>(true);
  const [recResults, setRecResults] = useState<VerticalModel[] | null>(null);
  const [recLoading, setRecLoading] = useState<boolean>(false);

  async function loadCatalog(domain: string, cpuFilter: boolean) {
    setLoading(true);
    setError(null);
    try {
      const [domRes, modRes] = await Promise.all([
        helixApi.verticalDomains(),
        helixApi.verticalModels({
          domain: domain === 'all' ? undefined : domain,
          cpu_compatible: cpuFilter ? true : undefined,
        }),
      ]);
      setDomains((domRes.items ?? []) as unknown as VerticalDomainSummary[]);
      setModels((modRes.items ?? []) as unknown as VerticalModel[]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach FastAPI /api/v1/vertical-ai endpoints.',
      );
      setModels([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCatalog(selectedDomain, cpuOnly);
  }, [selectedDomain, cpuOnly]);

  async function runRecommend() {
    setRecLoading(true);
    setError(null);
    try {
      const res = await helixApi.recommendVerticalModels({
        task: recTask,
        has_gpu: hasGpu,
        allow_license_review: allowLicenseReview,
      });
      setRecResults((res.items ?? []) as unknown as VerticalModel[]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Vertical AI recommender request failed.',
      );
    } finally {
      setRecLoading(false);
    }
  }

  return (
    <div className="space-y-6 p-6 text-zinc-100">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-lime-300">
            <Layers className="h-4 w-4" />
            Vertical AI Registry
          </div>
          <h1 className="mt-1 text-2xl font-semibold text-white">
            Specialized Bioinformatics Models
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Task-specific scientific foundation models across protein, structure, design,
            evolution, genomics, single-cell, and drug discovery. All runtime statuses reflect
            actual mounted adapters from FastAPI — no simulated inference.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCatalog(selectedDomain, cpuOnly)}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/30 p-4 text-sm text-red-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" />
            FastAPI Backend Unreachable
          </div>
          <p className="mt-1 text-xs text-red-200/80">{error}</p>
        </div>
      )}

      {/* Deterministic Task Recommender */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="h-4 w-4 text-lime-300" />
          Deterministic Model Recommender (Rule-Based)
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select
            value={recTask}
            onChange={(e) => setRecTask(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          >
            {RECOMMEND_TASKS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={hasGpu}
              onChange={(e) => setHasGpu(e.target.checked)}
              className="rounded border-zinc-600"
            />
            GPU available
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={allowLicenseReview}
              onChange={(e) => setAllowLicenseReview(e.target.checked)}
              className="rounded border-zinc-600"
            />
            Include license-review models
          </label>

          <button
            type="button"
            onClick={() => void runRecommend()}
            disabled={recLoading}
            className="rounded-lg bg-lime-300 px-4 py-2 text-xs font-semibold text-black hover:bg-lime-200 disabled:opacity-60"
          >
            {recLoading ? 'Evaluating...' : 'Recommend Models'}
          </button>
        </div>

        {recResults && (
          <div className="mt-4 space-y-2">
            {recResults.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No matching vertical AI models for the selected hardware and license filters.
              </p>
            ) : (
              recResults.map((m, idx) => (
                <div
                  key={m.model_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="mr-2 font-mono text-lime-300">#{idx + 1}</span>
                    <span className="font-semibold text-white">{m.name}</span>
                    <span className="ml-2 text-zinc-400">({m.provider} · {m.license})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400">{m.recommended_hardware}</span>
                    {statusBadge(m.runtime_status)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Domain Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedDomain('all')}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              selectedDomain === 'all'
                ? 'bg-lime-300 text-black'
                : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            All Domains
          </button>
          {domains.map((d) => (
            <button
              key={d.domain}
              type="button"
              onClick={() => setSelectedDomain(d.domain)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                selectedDomain === d.domain
                  ? 'bg-lime-300 text-black'
                  : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {d.domain} ({d.model_count})
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={cpuOnly}
            onChange={(e) => setCpuOnly(e.target.checked)}
            className="rounded border-zinc-600"
          />
          <Cpu className="h-3.5 w-3.5" />
          CPU-compatible only
        </label>
      </div>

      {/* Model Cards Grid */}
      {loading ? (
        <div className="text-sm text-zinc-400">Loading Vertical AI catalog from FastAPI...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {models.map((m) => (
            <article
              key={m.model_id}
              className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{m.name}</h3>
                    <p className="text-xs text-zinc-400">
                      {m.provider} · {m.parameter_count}
                    </p>
                  </div>
                  {statusBadge(m.runtime_status)}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-lime-300">
                    {m.domain}
                  </span>
                  <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {m.license}
                  </span>
                  {m.cpu_compatible && (
                    <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                      CPU-compatible
                    </span>
                  )}
                  {m.license_review_required && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                      <ShieldAlert className="h-3 w-3" />
                      License review
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs text-zinc-400">
                  <strong className="text-zinc-200">Tasks:</strong> {m.supported_tasks.join(', ')}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  <strong className="text-zinc-200">Hardware:</strong> {m.recommended_hardware}
                </p>
                {m.limitations.length > 0 && (
                  <p className="mt-2 text-[11px] text-zinc-500">{m.limitations[0]}</p>
                )}
              </div>

              <div className="mt-3 border-t border-zinc-800 pt-2 font-mono text-[11px] text-zinc-500">
                {m.repo_or_source}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
