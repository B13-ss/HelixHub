import React from 'react';
import { ArrowRight, CheckCircle2, Clock, Command, Copy } from 'lucide-react';
import { ActiveWorkspaceData, NavSectionId, SavedAnalysisRun } from '../types';

interface OverviewViewProps {
  workspace: ActiveWorkspaceData;
  onNavigate: (id: NavSectionId) => void;
  savedRunCount: number;
  projectCount: number;
  recentRuns: SavedAnalysisRun[];
  onOpenCommandPalette: () => void;
  onCopyDigest: () => void;
}

const RELEASE_ROADMAP = [
  {
    version: '1.4.0-rc1',
    title: 'Foundation & Protein Core',
    status: 'Current release candidate',
    items: 'Repository audit, TypeScript CPU biophysical engines, 11 unit tests, allowlisted UniProt/RCSB proxies, runtime registry.',
  },
  {
    version: '1.5.0',
    title: 'Protein Intelligence Validation',
    status: 'Planned target',
    items: 'Expanded ProteinGym/DMS benchmark suite, DSSP hydrogen-bond SS annotation, multi-chain complex contacts.',
  },
  {
    version: '1.6.0',
    title: 'Unified Python Model Runtime',
    status: 'Planned target',
    items: 'Optional FastAPI + PyTorch worker sidecar for genuine ESM-2, ESMC, ESMFold, and ProteinMPNN weights.',
  },
  {
    version: '1.7.0',
    title: 'Persistent Workflows & Postgres',
    status: 'Planned target',
    items: 'Database-backed DAG queues, S3-compatible artifact storage, multi-tenant auth, and checkpoint recovery.',
  },
  {
    version: '2.0.0',
    title: 'Multi-Domain Expansion',
    status: 'Planned target',
    items: 'Genomics (VCF/FASTQ), Transcriptomics (RNA-seq), Single-cell (Scanpy), and Drug Discovery (RDKit/docking).',
  },
];

const FEATURE_INVENTORY = [
  { domain: 'Protein Intelligence', target: 'protein' as NavSectionId, state: 'Validated', detail: 'FASTA parser, IUPAC validation, MW, pI, GRAVY, A280, DIWV, motifs, Gotoh BLOSUM62 alignment' },
  { domain: 'Mutation Analysis', target: 'mutation' as NavSectionId, state: 'Validated', detail: 'WT reference checks, BLOSUM62, Grantham distance, ΔpI/ΔMW/ΔGRAVY, motif gain/loss' },
  { domain: 'Evolutionary Biology', target: 'evolution' as NavSectionId, state: 'Validated', detail: 'Progressive alignment, Shannon entropy, pairwise identity matrix, NJ/UPGMA phylogram' },
  { domain: 'Structure Intelligence', target: 'structure' as NavSectionId, state: 'Validated', detail: 'PDB/mmCIF parser, 3D backbone viewer, contact map, Ramachandran, Horn Kabsch RMSD' },
  { domain: 'Scientific Workflows', target: 'workflows' as NavSectionId, state: 'Validated', detail: 'Topological DAG runner with cycle detection, timing, and SHA-256 artifact digests' },
  { domain: 'Vertical AI Model Hub', target: 'vertical_ai' as NavSectionId, state: 'API-backed', detail: 'Catalog of 14 specialized domain models across 7 bioinformatics verticals + deterministic recommender (/api/v1/vertical-ai)' },
  { domain: 'ESM-2 / ESMC / ESMFold', target: 'models' as NavSectionId, state: 'Unavailable', detail: 'Adapter specs registered; requires Python/PyTorch worker with local model weights' },
  { domain: 'Genomics / RNA-seq / Single-cell / Drug', target: 'genomics' as NavSectionId, state: 'Planned', detail: 'Explicitly unimplemented until dedicated validated engines are added in v2.0.0' },
];

export function OverviewView({
  workspace,
  onNavigate,
  savedRunCount,
  projectCount,
  recentRuns,
  onOpenCommandPalette,
  onCopyDigest,
}: OverviewViewProps) {
  const p = workspace.profile;
  const st = workspace.structure;

  return (
    <div className="space-y-8 max-w-[1240px]">
      {/* Signature Higgsfield-Inspired Editorial Hero */}
      <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] overflow-hidden">
        {/* Full-bleed acid-lime brand banner matched exactly to asset background (#D7FF00) */}
        <div className="bg-[#D7FF00] px-6 sm:px-10 py-5 sm:py-7 border-b border-[#1F2124] flex items-center justify-center">
          <img
            src="/assets/aistudio/helixhub-readme-banner-1600x500-1_d1e27d4c.png"
            alt="HelixHub brand wordmark and orbital emblem"
            referrerPolicy="no-referrer"
            className="w-full max-w-[780px] h-auto max-h-[168px] object-contain"
          />
        </div>

        {/* High-contrast black editorial deck */}
        <div className="p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-neutral-400">
              <span className="text-[#D1FE17]">Release 1.4.0-rc1</span>
              <span aria-hidden="true">·</span>
              <span>Engineering Audit &amp; Protein Intelligence</span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-display font-extrabold tracking-[-0.03em] text-[#F7F7F8] leading-[1.08]">
              Reproducible computational biology built for scientific rigor.
            </h1>
            <p className="text-[15px] text-neutral-400 leading-relaxed max-w-2xl">
              Deterministic, CPU-executable protein sequence analysis, mutation physicochemical scoring,
              evolutionary conservation, structural geometry, DAG workflows, and evidence-grounded research assistance.
              Unloaded foundation models and future omics domains remain explicitly marked unavailable.
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-3 lg:items-end">
            <button
              type="button"
              onClick={() => onNavigate('protein')}
              className="w-full sm:w-auto lg:w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#D1FE17] text-[#050505] text-sm font-bold hover:bg-[#BEEC00] transition-colors whitespace-nowrap"
            >
              Open Protein Intelligence
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="w-full sm:w-auto lg:w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md border border-[#2C2F34] text-[#F7F7F8] text-sm font-medium hover:bg-[#17191C] hover:border-neutral-500 transition-colors whitespace-nowrap"
            >
              <Command className="w-3.5 h-3.5 text-[#D1FE17]" />
              Quick Switch &amp; Actions
            </button>
            <div className="text-[11px] font-mono text-neutral-500 lg:text-right pt-0.5">
              Active: {workspace.sequenceLabel} ({p?.length ?? 0} aa)
            </div>
          </div>
        </div>
      </section>

      {/* Live Active Target Biophysical Telemetry */}
      {p && (
        <section className="rounded-xl border border-[#1F2124] bg-[#0D0E10] overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#1F2124] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-xs font-display font-bold text-[#F7F7F8]">Active Target Snapshot</span>
              <span className="text-xs font-mono text-[#D1FE17]">{workspace.accession}</span>
              <span className="text-xs text-neutral-400">{workspace.sequenceLabel}</span>
            </div>
            <button
              type="button"
              onClick={onCopyDigest}
              className="inline-flex items-center gap-1.5 text-[11px] font-mono text-neutral-400 hover:text-[#D1FE17] transition-colors whitespace-nowrap"
              title="Copy SHA-256 input digest"
            >
              <Copy className="w-3 h-3" />
              SHA-256: {p.sha256.slice(0, 12)}…
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-[#1F2124]">
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">Length</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">{p.length} aa</div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">MW (avg)</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">
                {(p.molecularWeightAvgDa / 1000).toFixed(2)} kDa
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">pI ({p.pkaScale})</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#D1FE17] tabular-nums">
                {p.isoelectricPoint.toFixed(2)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">GRAVY</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">
                {p.gravy.toFixed(3)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">Stability (DIWV)</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">
                {p.instabilityIndex.toFixed(1)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-[11px] text-neutral-500">3D Radius (Rg)</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">
                {st ? `${st.radiusOfGyration.toFixed(2)} Å` : '—'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Studio Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#1F2124] rounded-xl bg-[#0D0E10] divide-y lg:divide-y-0 lg:divide-x divide-[#1F2124]">
        <div className="p-5 sm:p-6">
          <div className="text-xs text-neutral-500">Validated Domains</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#F7F7F8] tabular-nums tracking-tight">5 / 9</div>
          <div className="mt-1 text-xs text-neutral-400">Protein · Mut · Evo · 3D · DAG</div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-xs text-neutral-500">Automated Logic Tests</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#D1FE17] tabular-nums tracking-tight">11 passing</div>
          <div className="mt-1 text-xs text-neutral-400">node:test scientific suite</div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-xs text-neutral-500">Local Projects / Runs</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#F7F7F8] tabular-nums tracking-tight">
            {projectCount} / {savedRunCount}
          </div>
          <div className="mt-1 text-xs text-neutral-400">Browser storage + JSON export</div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-xs text-neutral-500">Foundation Weights</div>
          <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-amber-300 tabular-nums tracking-tight">0 loaded</div>
          <div className="mt-1 text-xs text-neutral-400">CPU-only container runtime</div>
        </div>
      </section>

      {/* Studio Quick-Launch Bento (4 Validated Engines) */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-display font-bold tracking-tight text-[#F7F7F8]">Validated Workspaces</h2>
          <span className="text-xs text-neutral-500">Deterministic CPU engines</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { id: 'protein' as NavSectionId, num: '01', title: 'Protein Intelligence', desc: 'FASTA QC, MW, pI, hydropathy, motifs & Gotoh alignment.' },
            { id: 'mutation' as NavSectionId, num: '02', title: 'Mutation Analysis', desc: 'BLOSUM62, Grantham distance & physicochemical shifts.' },
            { id: 'evolution' as NavSectionId, num: '03', title: 'Evolutionary Biology', desc: 'MSA conservation, identity heatmap & NJ/UPGMA trees.' },
            { id: 'structure' as NavSectionId, num: '04', title: 'Structure Intelligence', desc: 'PDB/mmCIF 3D backbone, contacts & Horn Kabsch RMSD.' },
          ].map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className="group text-left flex flex-col justify-between p-5 rounded-xl bg-[#0D0E10] border border-[#1F2124] hover:border-[#D1FE17] hover:bg-[#121417] transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#D1FE17]">{card.num}</span>
                  <ArrowRight className="w-4 h-4 text-neutral-600 group-hover:text-[#D1FE17] group-hover:translate-x-0.5 transition-all" />
                </div>
                <div className="text-[15px] font-display font-bold text-[#F7F7F8]">{card.title}</div>
                <p className="text-xs text-neutral-400 leading-relaxed">{card.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Saved Runs Ledger */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1F2124] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#F7F7F8]">Recent Saved Runs</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Immutable SHA-256 lineage snapshots stored in your active browser workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="text-xs font-medium text-[#D1FE17] hover:underline whitespace-nowrap"
          >
            Open Projects &amp; Datasets
          </button>
        </div>
        {recentRuns.length === 0 ? (
          <div className="px-6 py-7 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-400">
            <span>No analysis runs archived yet. Save a sequence, mutation, alignment, structure, or DAG run to track its provenance here.</span>
            <button
              type="button"
              onClick={() => onNavigate('workflows')}
              className="px-3.5 py-2 rounded-md border border-[#2C2F34] text-neutral-200 hover:border-[#D1FE17] hover:text-[#D1FE17] transition-colors whitespace-nowrap"
            >
              Run DAG workflow
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#17191C]">
            {recentRuns.slice(0, 4).map((run) => (
              <div key={run.id} className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#131518] transition-colors">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F7F7F8] truncate">{run.title}</div>
                  <div className="text-xs text-neutral-400 font-mono mt-0.5 truncate">{run.summary}</div>
                </div>
                <div className="text-[11px] font-mono text-neutral-500 whitespace-nowrap tabular-nums">
                  {run.kind} · {run.sha256.slice(0, 10)}…
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Feature & Scientific Honesty Inventory */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1F2124] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-[#F7F7F8]">Existing Feature &amp; Validation Inventory</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Truthful capability status distinguishing executed CPU algorithms from planned modules.
            </p>
          </div>
          <span className="text-[11px] font-mono text-neutral-500">
            React 19 · Vite 8 · Express 4 · TypeScript 7
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1F2124] text-xs text-neutral-500 text-left">
                <th className="py-3 px-6 font-medium">Domain / Capability</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-6 font-medium">Technical Reality</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#17191C]">
              {FEATURE_INVENTORY.map((row) => (
                <tr key={row.domain} className="hover:bg-[#131518] transition-colors">
                  <td className="py-3 px-6 font-medium text-neutral-200 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onNavigate(row.target)}
                      className="hover:text-[#D1FE17] transition-colors text-left"
                    >
                      {row.domain}
                    </button>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-xs font-mono">
                    {row.state === 'Validated' || row.state === 'API-backed' ? (
                      <span className="inline-flex items-center gap-1.5 text-[#D1FE17]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {row.state}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-neutral-500">
                        <Clock className="w-3.5 h-3.5" />
                        {row.state}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-6 text-xs text-neutral-400">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Release Roadmap */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-display font-bold tracking-tight text-[#F7F7F8]">Release Strategy</h2>
          <span className="text-xs text-neutral-500">Incremental architecture</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {RELEASE_ROADMAP.map((r, idx) => {
            const current = r.version === '1.4.0-rc1';
            return (
              <div
                key={r.version}
                className={`rounded-xl p-5 space-y-2 border transition-colors ${
                  current
                    ? 'bg-[#11130C] border-[#D1FE17]/50'
                    : 'bg-[#0D0E10] border-[#1F2124]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className={current ? 'text-[#D1FE17]' : 'text-neutral-400'}>
                    0{idx + 1}. {r.version}
                  </span>
                  <span className="text-neutral-500">{r.status}</span>
                </div>
                <div className="text-sm font-display font-bold text-[#F7F7F8]">{r.title}</div>
                <p className="text-xs text-neutral-400 leading-relaxed">{r.items}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
