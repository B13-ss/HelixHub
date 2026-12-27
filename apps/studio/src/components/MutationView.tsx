import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { analyzeMutations, MutationAnalysisResult } from '../bio/mutation';
import { ActiveWorkspaceData, NavSectionId, WorkspacePreferences } from '../types';

interface MutationViewProps {
  workspace: ActiveWorkspaceData;
  prefs: WorkspacePreferences;
  onUpdateWorkspace: (patch: Partial<ActiveWorkspaceData>) => void;
  onSaveRun: (kind: 'mutation', title: string, summary: string, sha256: string, payload: Record<string, unknown>) => void;
  onNavigate: (id: NavSectionId) => void;
}

export function MutationView({ workspace, prefs, onUpdateWorkspace, onSaveRun, onNavigate }: MutationViewProps) {
  const [input, setInput] = useState(workspace.mutationsInput);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedFlag, setSavedFlag] = useState(false);

  const result: MutationAnalysisResult | null = workspace.mutationResult;

  const runScoring = (raw: string) => {
    setErrorMsg(null);
    if (!workspace.profile) {
      setErrorMsg('Load and validate a reference protein sequence in Protein Intelligence first.');
      return;
    }
    try {
      const res = analyzeMutations(workspace.profile.sequence, raw, {
        pkaScale: prefs.pkaScale,
        pH: prefs.defaultPH,
      });
      onUpdateWorkspace({ mutationsInput: raw, mutationResult: res });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mutation analysis failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1200px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Mutation Analysis
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Strict reference-validated substitution scoring using BLOSUM62, Grantham (1974) distance, biophysical deltas, and motif diffs.
          </p>
        </div>
        <button
          type="button"
          disabled={!result}
          onClick={() => {
            if (!result) return;
            const label = result.mutations.map((m) => m.mutation.label).join(', ');
            onSaveRun(
              'mutation',
              `${workspace.accession}: ${label}`,
              `ΔMW ${result.combinedDeltaMW.toFixed(2)} Da · ΔpI ${result.combinedDeltaPI.toFixed(2)} · ΔGRAVY ${result.combinedDeltaGravy.toFixed(3)}`,
              result.mutantProfile.sha256,
              { mutations: label, deltaMW: result.combinedDeltaMW, deltaPI: result.combinedDeltaPI }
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

      {/* Explicit scientific boundary notice */}
      <div className="bg-[#0E1623] border border-amber-500/30 rounded-lg px-5 py-3.5 text-xs text-amber-100/90 leading-relaxed">
        <strong className="font-semibold text-amber-200">Methodological boundary:</strong>{' '}
        This workspace computes deterministic substitution-matrix and physicochemical shifts only. It does{' '}
        <strong>not</strong> emit deep-learning protein language model predictions (ESM-2 / ESMC require local PyTorch weights — inspect{' '}
        <button type="button" onClick={() => onNavigate('models')} className="underline text-amber-200 hover:text-amber-100">
          Model Library
        </button>
        ) and does not replace experimental deep mutational scanning or clinical pathogenicity evidence.
      </div>

      {/* Input form */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
          <span>
            Active reference: <span className="text-neutral-200 font-medium">{workspace.sequenceLabel}</span>{' '}
            (<span className="font-mono text-[#D1FE17]">{workspace.accession}</span>, {workspace.profile?.length ?? 0} aa)
          </span>
          <button type="button" onClick={() => onNavigate('protein')} className="text-[#D1FE17] hover:text-[#D1FE17]">
            Change reference sequence
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            aria-label="Mutations list"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. K48R, I44A or p.D52N"
            className="flex-1 rounded-md bg-[#050505] border border-[#26292E] px-3.5 py-2.5 text-sm font-mono text-[#F7F7F8] focus:outline-none focus:border-[#D1FE17]"
          />
          <button
            type="button"
            onClick={() => runScoring(input)}
            className="px-5 py-2.5 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00] whitespace-nowrap"
          >
            Validate &amp; score
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-md bg-rose-950/50 border border-rose-800/70 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {result && (
        <div className="space-y-6">
          {/* Combined Wild-type vs Mutant delta bar */}
          <div className="grid grid-cols-2 md:grid-cols-5 border border-[#1F2124] rounded-lg bg-[#0D0E10] divide-y md:divide-y-0 md:divide-x divide-[#1F2124]">
            {[
              { label: 'Δ Molecular Weight', val: `${result.combinedDeltaMW >= 0 ? '+' : ''}${result.combinedDeltaMW.toFixed(2)} Da` },
              { label: 'Δ Isoelectric Point', val: `${result.combinedDeltaPI >= 0 ? '+' : ''}${result.combinedDeltaPI.toFixed(2)}` },
              { label: `Δ Net Charge (pH ${prefs.defaultPH.toFixed(1)})`, val: `${result.combinedDeltaCharge >= 0 ? '+' : ''}${result.combinedDeltaCharge.toFixed(2)}` },
              { label: 'Δ GRAVY', val: `${result.combinedDeltaGravy >= 0 ? '+' : ''}${result.combinedDeltaGravy.toFixed(3)}` },
              { label: 'Δ Instability Index', val: `${result.combinedDeltaInstability >= 0 ? '+' : ''}${result.combinedDeltaInstability.toFixed(2)}` },
            ].map((item) => (
              <div key={item.label} className="p-4">
                <div className="text-[11px] text-neutral-500">{item.label}</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#F7F7F8] tabular-nums">{item.val}</div>
              </div>
            ))}
          </div>

          {/* Per-mutation breakdown table */}
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1F2124] text-sm font-semibold text-[#F7F7F8]">
              Substitution Detail Table
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1F2124] text-neutral-500 text-left">
                    <th className="py-2.5 px-4 font-medium">Variant</th>
                    <th className="py-2.5 px-4 font-medium text-right">BLOSUM62</th>
                    <th className="py-2.5 px-4 font-medium text-right">Grantham</th>
                    <th className="py-2.5 px-4 font-medium text-right">Δ Hydropathy</th>
                    <th className="py-2.5 px-4 font-medium text-right">Δ Mass (Da)</th>
                    <th className="py-2.5 px-4 font-medium">Local Context (±5 aa)</th>
                    <th className="py-2.5 px-4 font-medium">Heuristic Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17191C]">
                  {result.mutations.map((d) => (
                    <tr key={d.mutation.label} className="hover:bg-[#141619]">
                      <td className="py-3 px-4 font-mono font-semibold text-[#D1FE17]">{d.mutation.label}</td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums text-neutral-200">{d.blosum62}</td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums text-neutral-200">
                        {d.grantham} <span className="text-neutral-500 font-sans">({d.granthamClass})</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums text-neutral-200">
                        {d.deltaHydropathy >= 0 ? '+' : ''}{d.deltaHydropathy.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono text-right tabular-nums text-neutral-200">
                        {d.deltaMassDa >= 0 ? '+' : ''}{d.deltaMassDa.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono text-neutral-300">
                        <div>{d.contextWindowWT} <span className="text-neutral-500">WT</span></div>
                        <div className="text-amber-300">{d.contextWindowMut} <span className="text-neutral-500">Mut</span></div>
                      </td>
                      <td className="py-3 px-4 text-neutral-300">
                        <div>{d.heuristicTier}</div>
                        {d.structuralFlags.map((f, i) => (
                          <div key={i} className="text-[11px] text-amber-300/90 mt-0.5">{f}</div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Motif impact summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-2 text-xs">
              <div className="font-semibold text-[#F7F7F8]">PROSITE Motifs Disrupted ({result.totalMotifsLost.length})</div>
              {result.totalMotifsLost.length === 0 ? (
                <p className="text-neutral-500">No consensus motifs lost by the combined substitutions.</p>
              ) : (
                <ul className="space-y-1 text-rose-300 font-mono">
                  {result.totalMotifsLost.map((m, i) => (
                    <li key={i}>{m.motifId} {m.name} @ {m.start}–{m.end} ({m.matched})</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-2 text-xs">
              <div className="font-semibold text-[#F7F7F8]">PROSITE Motifs Created ({result.totalMotifsGained.length})</div>
              {result.totalMotifsGained.length === 0 ? (
                <p className="text-neutral-500">No new consensus motifs introduced.</p>
              ) : (
                <ul className="space-y-1 text-[#D1FE17] font-mono">
                  {result.totalMotifsGained.map((m, i) => (
                    <li key={i}>{m.motifId} {m.name} @ {m.start}–{m.end} ({m.matched})</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
