import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { analyzeEvolution } from '../bio/evolution';
import { SAMPLE_MSA_FASTA } from '../bio/samples';
import { ActiveWorkspaceData } from '../types';
import { EntropyChart, IdentityHeatmap, PhylogeneticTreeSvg } from './ScientificCharts';

interface EvolutionViewProps {
  workspace: ActiveWorkspaceData;
  onUpdateWorkspace: (patch: Partial<ActiveWorkspaceData>) => void;
  onSaveRun: (kind: 'evolution', title: string, summary: string, sha256: string, payload: Record<string, unknown>) => void;
}

export function EvolutionView({ workspace, onUpdateWorkspace, onSaveRun }: EvolutionViewProps) {
  const [draft, setDraft] = useState(workspace.msaFasta);
  const [treeMethod, setTreeMethod] = useState<'Neighbor-Joining' | 'UPGMA'>('Neighbor-Joining');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedFlag, setSavedFlag] = useState(false);

  const evo = workspace.evolutionResult;

  const run = (text: string, method = treeMethod) => {
    setErrorMsg(null);
    try {
      const result = analyzeEvolution(text, method);
      onUpdateWorkspace({ msaFasta: text, evolutionResult: result });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Evolutionary analysis failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1240px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Evolutionary Biology
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Multiple sequence alignment, Shannon entropy conservation, pairwise identity matrices, and Neighbor-Joining / UPGMA trees.
          </p>
        </div>
        <button
          type="button"
          disabled={!evo}
          onClick={() => {
            if (!evo) return;
            onSaveRun(
              'evolution',
              `MSA (${evo.ids.length} seqs, ${evo.alignmentLength} cols)`,
              `Mean identity ${evo.meanIdentity.toFixed(1)}% · Mean conservation ${(evo.meanConservation * 100).toFixed(1)}% · ${evo.treeMethod}`,
              evo.sha256,
              { count: evo.ids.length, length: evo.alignmentLength, treeMethod: evo.treeMethod }
            );
            setSavedFlag(true);
            setTimeout(() => setSavedFlag(false), 1800);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2C2F34] text-xs font-medium text-neutral-200 hover:bg-[#17191D] disabled:opacity-50 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5" />
          {savedFlag ? 'Saved' : 'Save run'}
        </button>
      </div>

      {/* Multi-FASTA input */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <label htmlFor="msa-input" className="text-neutral-300 font-medium">
            Multi-FASTA homolog or variant family (2–24 sequences)
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setDraft(SAMPLE_MSA_FASTA);
                run(SAMPLE_MSA_FASTA, treeMethod);
              }}
              className="text-[#D1FE17] hover:text-[#D1FE17]"
            >
              Load Ubiquitin reference panel
            </button>
            <select
              aria-label="Tree reconstruction method"
              value={treeMethod}
              onChange={(e) => {
                const next = e.target.value as 'Neighbor-Joining' | 'UPGMA';
                setTreeMethod(next);
                run(draft, next);
              }}
              className="bg-[#050505] border border-[#2C2F34] rounded px-2.5 py-1 text-neutral-200"
            >
              <option value="Neighbor-Joining">Neighbor-Joining</option>
              <option value="UPGMA">UPGMA</option>
            </select>
          </div>
        </div>
        <textarea
          id="msa-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={6}
          spellCheck={false}
          className="w-full rounded-md bg-[#050505] border border-[#26292E] px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#D1FE17]"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-neutral-500">
            Default sample pairs verified Human (P0CG48) &amp; Yeast (P0CG63) Ubiquitin with 3 explicitly labeled synthetic surface-variant sequences.
          </p>
          <button
            type="button"
            onClick={() => run(draft, treeMethod)}
            className="px-4 py-2 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00]"
          >
            Analyze alignment &amp; tree
          </button>
        </div>
        {errorMsg && (
          <div role="alert" className="rounded-md bg-rose-950/50 border border-rose-800/70 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {evo && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 border border-[#1F2124] rounded-lg bg-[#0D0E10] divide-y md:divide-y-0 md:divide-x divide-[#1F2124]">
            <div className="p-4">
              <div className="text-xs text-neutral-500">Sequences</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">{evo.ids.length}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Alignment Length</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">{evo.alignmentLength} cols</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Mean Pairwise Identity</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#D1FE17] tabular-nums">{evo.meanIdentity.toFixed(1)}%</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Mean Conservation</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">{(evo.meanConservation * 100).toFixed(1)}%</div>
            </div>
          </div>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5">
            <EntropyChart columns={evo.columns} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#F7F7F8]">Pairwise Sequence Identity Matrix</h2>
              <IdentityHeatmap ids={evo.ids} matrix={evo.identityMatrix} />
            </div>
            <div className="lg:col-span-6 bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F7F7F8]">Phylogenetic Tree ({evo.treeMethod})</h2>
                <span className="text-[11px] font-mono text-neutral-500">Poisson-corrected</span>
              </div>
              <PhylogeneticTreeSvg root={evo.tree} />
            </div>
          </div>

          {/* Highlighted MSA Viewer */}
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h2 className="text-sm font-semibold text-[#F7F7F8]">Aligned Sequence Matrix (divergent positions highlighted)</h2>
              <span className="text-neutral-500 font-mono">SHA-256: {evo.sha256.slice(0, 14)}…</span>
            </div>
            <div className="overflow-x-auto bg-[#050505] border border-[#1D1F23] rounded p-4 font-mono text-xs leading-relaxed">
              <table className="border-collapse">
                <tbody>
                  {evo.ids.map((id, rIdx) => (
                    <tr key={id}>
                      <td className="pr-4 text-neutral-400 whitespace-nowrap select-none">{id}</td>
                      <td className="whitespace-nowrap">
                        {evo.alignedSequences[rIdx].split('').map((ch, cIdx) => {
                          const cons = evo.consensus[cIdx]?.toUpperCase();
                          const differs = cons && ch !== '-' && ch.toUpperCase() !== cons;
                          return (
                            <span
                              key={cIdx}
                              title={`Pos ${cIdx + 1}: ${ch} (consensus: ${cons || '-'})`}
                              className={differs ? 'bg-amber-500/30 text-amber-200 font-semibold px-[1px] rounded-[2px]' : 'text-neutral-300'}
                            >
                              {ch}
                            </span>
                          );
                        })}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-[#1F2124]">
                    <td className="pr-4 pt-1 text-[#D1FE17] whitespace-nowrap select-none">Consensus</td>
                    <td className="pt-1 text-[#D1FE17]/90 whitespace-nowrap">{evo.consensus}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 text-xs text-neutral-400 space-y-1.5">
            <div className="font-medium text-neutral-200">Methodological Limitations</div>
            <ul className="list-disc pl-4 space-y-1">
              {evo.limitations.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
