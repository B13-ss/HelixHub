import React, { useState } from 'react';
import { CheckCircle2, Download, Play, XCircle } from 'lucide-react';
import { DEFAULT_PROTEIN_DAG, executeWorkflowDag } from '../bio/workflow';
import { ActiveWorkspaceData, NavSectionId, WorkspacePreferences } from '../types';

interface WorkflowViewProps {
  workspace: ActiveWorkspaceData;
  prefs: WorkspacePreferences;
  onUpdateWorkspace: (patch: Partial<ActiveWorkspaceData>) => void;
  onSaveRun: (kind: 'workflow', title: string, summary: string, sha256: string, payload: Record<string, unknown>) => void;
  onNavigate: (id: NavSectionId) => void;
}

const NODE_POSITIONS: Record<string, { x: number; y: number }> = {
  n_validate: { x: 40, y: 120 },
  n_profile: { x: 250, y: 40 },
  n_motifs: { x: 250, y: 120 },
  n_msa: { x: 250, y: 200 },
  n_mutation: { x: 470, y: 80 },
  n_report: { x: 690, y: 120 },
};

export function WorkflowView({ workspace, prefs, onUpdateWorkspace, onSaveRun, onNavigate }: WorkflowViewProps) {
  const [workflowName, setWorkflowName] = useState('Protein Intelligence End-to-End DAG');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const runOutput = workspace.lastWorkflowRun;

  const handleExecute = () => {
    setErrorMsg(null);
    try {
      const output = executeWorkflowDag(DEFAULT_PROTEIN_DAG, {
        workflowName,
        sequenceName: workspace.sequenceLabel,
        rawSequence: workspace.rawFasta,
        mutations: workspace.mutationsInput,
        msaFasta: workspace.msaFasta,
        pkaScale: prefs.pkaScale,
        pH: prefs.defaultPH,
        hydropathyWindow: prefs.hydropathyWindow,
      });
      onUpdateWorkspace({
        lastWorkflowRun: output,
        ...(output.profile ? { profile: output.profile } : {}),
        ...(output.motifs ? { motifs: output.motifs } : {}),
        ...(output.mutationResult ? { mutationResult: output.mutationResult } : {}),
        ...(output.evolutionResult ? { evolutionResult: output.evolutionResult } : {}),
      });
      onSaveRun(
        'workflow',
        `${workflowName} (${workspace.accession})`,
        `${output.steps.filter((s) => s.status === 'completed').length}/${output.steps.length} steps · ${output.totalDurationMs} ms`,
        output.provenanceHash,
        { workflowId: output.workflowId, status: output.status, executionOrder: output.executionOrder }
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Workflow execution failed.');
    }
  };

  const statusMap = new Map(runOutput?.steps.map((s) => [s.nodeId, s]) ?? []);

  return (
    <div className="space-y-6 max-w-[1200px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Scientific Workflows
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Deterministic DAG execution with Kahn topological sorting, cycle detection, real per-step latency, and SHA-256 lineage digests.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {runOutput && (
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify({ spec: DEFAULT_PROTEIN_DAG, run: runOutput }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${runOutput.workflowId}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D]"
            >
              <Download className="w-3.5 h-3.5" />
              Export DAG JSON
            </button>
          )}
          <button
            type="button"
            onClick={handleExecute}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00]"
          >
            <Play className="w-3.5 h-3.5" />
            Execute workflow
          </button>
        </div>
      </div>

      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[260px]">
            <label htmlFor="wf-name" className="text-xs text-neutral-400 whitespace-nowrap">Pipeline name:</label>
            <input
              id="wf-name"
              type="text"
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              className="flex-1 max-w-sm bg-[#050505] border border-[#2C2F34] rounded px-3 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-[#D1FE17]"
            />
          </div>
          <div className="text-xs text-neutral-400 font-mono">
            Input: {workspace.accession} · Mut: {workspace.mutationsInput || 'none'}
          </div>
        </div>

        {/* Visual DAG Graph */}
        <div className="overflow-x-auto bg-[#050505] border border-[#1D1F23] rounded-md p-4">
          <svg viewBox="0 0 880 280" className="w-full min-w-[680px] h-auto block" role="img" aria-label="Scientific workflow directed acyclic graph">
            <defs>
              <marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="#D1FE17" />
              </marker>
            </defs>
            {/* Edges */}
            {DEFAULT_PROTEIN_DAG.flatMap((node) =>
              node.dependsOn.map((dep) => {
                const a = NODE_POSITIONS[dep];
                const b = NODE_POSITIONS[node.id];
                return (
                  <path
                    key={`${dep}-${node.id}`}
                    d={`M ${a.x + 150} ${a.y + 28} C ${a.x + 185} ${a.y + 28}, ${b.x - 35} ${b.y + 28}, ${b.x} ${b.y + 28}`}
                    fill="none"
                    stroke="#3E434C"
                    strokeWidth="1.6"
                    markerEnd="url(#arrow)"
                  />
                );
              })
            )}
            {/* Nodes */}
            {DEFAULT_PROTEIN_DAG.map((node) => {
              const p = NODE_POSITIONS[node.id];
              const st = statusMap.get(node.id);
              const stroke =
                st?.status === 'completed'
                  ? '#D1FE17'
                  : st?.status === 'failed'
                    ? '#f43f5e'
                    : '#2C2F34';
              return (
                <g key={node.id} transform={`translate(${p.x}, ${p.y})`}>
                  <rect width="150" height="56" rx="6" fill="#0D0E10" stroke={stroke} strokeWidth="1.4" />
                  <text x="12" y="23" className="fill-[#F7F7F8] text-[11px] font-semibold">
                    {node.label}
                  </text>
                  <text x="12" y="40" className="fill-neutral-400 text-[9.5px] font-mono tabular-nums">
                    {st ? `${st.status} · ${st.durationMs} ms` : 'ready'}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded bg-rose-950/50 border border-rose-800/70 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {runOutput && (
        <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1F2124] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-[#F7F7F8]">
              Execution Trace · <span className="font-mono text-[#D1FE17]">{runOutput.workflowId}</span>
            </div>
            <div className="font-mono text-neutral-400 tabular-nums">
              Total {runOutput.totalDurationMs} ms · Lineage {runOutput.provenanceHash.slice(0, 16)}…
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#1F2124] text-neutral-500 text-left">
                  <th className="py-2.5 px-4 font-medium">Step</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time</th>
                  <th className="py-2.5 px-4 font-medium">Artifact Hash</th>
                  <th className="py-2.5 px-4 font-medium">Output Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#17191C]">
                {runOutput.steps.map((s) => (
                  <tr key={s.nodeId}>
                    <td className="py-2.5 px-4 text-neutral-200 font-medium whitespace-nowrap">{s.label}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono">
                      {s.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-[#D1FE17]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-300">
                          <XCircle className="w-3.5 h-3.5" /> {s.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-neutral-300">{s.durationMs.toFixed(2)} ms</td>
                    <td className="py-2.5 px-4 font-mono text-neutral-500">{s.artifactHash || '—'}</td>
                    <td className="py-2.5 px-4 text-neutral-300">{s.error || s.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 border-t border-[#1F2124] flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs text-[#D1FE17] hover:text-[#D1FE17]"
            >
              Open generated scientific report →
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
