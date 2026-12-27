import React from 'react';
import { Copy, Download, Printer } from 'lucide-react';
import { METHOD_REFERENCES } from '../bio/constants';
import { ActiveWorkspaceData } from '../types';

export function ReportsView({
  workspace,
  onNotify,
}: {
  workspace: ActiveWorkspaceData;
  onNotify?: (msg: string) => void;
}) {
  const p = workspace.profile;
  const mut = workspace.mutationResult;
  const evo = workspace.evolutionResult;
  const st = workspace.structure;

  const buildMarkdown = () => {
    const lines: string[] = [
      `# HelixHub Reproducible Research Report`,
      ``,
      `- **Target:** ${workspace.sequenceLabel} (${workspace.accession})`,
      `- **Organism:** ${workspace.organism}`,
      `- **Generated:** ${new Date().toISOString()}`,
      `- **Platform:** HelixHub v1.6.0-alpha`,
      `- **Input SHA-256:** \`${p?.sha256 ?? 'N/A'}\``,
      ``,
    ];
    if (p) {
      lines.push(
        `## 1. Protein Physicochemical Analysis`,
        `| Metric | Value |`,
        `|---|---|`,
        `| Length | ${p.length} aa |`,
        `| Molecular Weight (avg) | ${p.molecularWeightAvgDa.toFixed(2)} Da |`,
        `| Molecular Weight (mono) | ${p.molecularWeightMonoDa.toFixed(2)} Da |`,
        `| Theoretical pI (${p.pkaScale}) | ${p.isoelectricPoint.toFixed(2)} |`,
        `| Net Charge (pH ${p.pH.toFixed(1)}) | ${p.netChargeAtPH.toFixed(2)} |`,
        `| GRAVY (Kyte-Doolittle) | ${p.gravy.toFixed(3)} |`,
        `| Instability Index (DIWV) | ${p.instabilityIndex.toFixed(2)} (${p.stabilityClass}) |`,
        `| Aliphatic Index | ${p.aliphaticIndex.toFixed(2)} |`,
        `| A280 Extinction (reduced / oxidized) | ${p.extinctionReduced} / ${p.extinctionOxidized} M⁻¹cm⁻¹ |`,
        ``
      );
    }
    if (mut) {
      lines.push(`## 2. Mutation Physicochemical Summary`);
      lines.push(`> ${mut.caveat}`, ``);
      for (const d of mut.mutations) {
        lines.push(`- **${d.mutation.label}**: BLOSUM62 ${d.blosum62}, Grantham ${d.grantham} (${d.granthamClass}), ΔHydropathy ${d.deltaHydropathy.toFixed(2)}, ΔMass ${d.deltaMassDa.toFixed(2)} Da`);
      }
      lines.push(``);
    }
    if (evo) {
      lines.push(
        `## 3. Evolutionary Conservation Summary`,
        `- Sequences aligned: ${evo.ids.length} (${evo.alignmentLength} columns)`,
        `- Mean pairwise identity: ${evo.meanIdentity.toFixed(2)}%`,
        `- Mean conservation: ${(evo.meanConservation * 100).toFixed(1)}%`,
        `- Tree method: ${evo.treeMethod} (Poisson-corrected distance)`,
        ``
      );
    }
    if (st) {
      lines.push(
        `## 4. Structure Summary`,
        `- Label: ${workspace.structureLabel} (${st.format})`,
        `- Residues / Atoms: ${st.residues.length} / ${st.atoms.length}`,
        `- Radius of gyration: ${st.radiusOfGyration.toFixed(2)} Å`,
        `- SS annotation source: ${st.ssSource}`,
        workspace.rmsdResult ? `- Kabsch Cα RMSD: ${workspace.rmsdResult.rmsd.toFixed(3)} Å (${workspace.rmsdResult.alignedPairs} pairs)` : '',
        ``
      );
    }
    lines.push(`## 5. Limitations`);
    for (const l of p?.limitations ?? []) lines.push(`- ${l}`);
    lines.push(`- Deep-learning foundation models (ESM-2, ESMC, ESMFold, AlphaFold, ProteinMPNN) are NOT active in this CPU runtime.`);
    lines.push(``, `## 6. Method References`);
    for (const ref of METHOD_REFERENCES) {
      lines.push(`- ${ref.authors} (${ref.year}). *${ref.title}*. ${ref.journal}. (${ref.usedFor})`);
    }
    return lines.filter((x) => x !== undefined).join('\n');
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${filename}`);
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdown());
      onNotify?.('Copied Markdown report to clipboard');
    } catch {
      onNotify?.('Clipboard permission unavailable');
    }
  };

  return (
    <div className="space-y-6 max-w-[1000px]">
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Reproducible Reports
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Structured scientific summary generated directly from live computations, complete with SHA-256 provenance, limitations, and citations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D] whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" /> Copy Markdown
          </button>
          <button
            type="button"
            onClick={() => downloadFile(buildMarkdown(), `${workspace.accession}_report.md`, 'text/markdown;charset=utf-8')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Markdown
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                JSON.stringify(
                  {
                    platform: 'HelixHub v1.6.0-alpha',
                    generatedAt: new Date().toISOString(),
                    target: { label: workspace.sequenceLabel, accession: workspace.accession, organism: workspace.organism },
                    profile: p,
                    mutations: mut,
                    evolution: evo ? { ids: evo.ids, alignmentLength: evo.alignmentLength, meanIdentity: evo.meanIdentity, meanConservation: evo.meanConservation, treeMethod: evo.treeMethod, sha256: evo.sha256 } : null,
                    structure: st ? { label: workspace.structureLabel, format: st.format, residues: st.residues.length, rg: st.radiusOfGyration, ssSource: st.ssSource, sha256: st.sha256, rmsd: workspace.rmsdResult?.rmsd ?? null } : null,
                    references: METHOD_REFERENCES,
                  },
                  null,
                  2
                ),
                `${workspace.accession}_artifact.json`,
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> JSON Artifact
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {/* Printable Report Surface */}
      <article className="print-surface bg-[#0D0E10] border border-[#1F2124] rounded-lg p-6 lg:p-8 space-y-6 text-sm">
        <header className="border-b border-[#1F2124] pb-5 space-y-1.5">
          <div className="text-xs font-mono text-[#D1FE17]">HelixHub Reproducible Analysis Report · v1.6.0-alpha</div>
          <h2 className="text-2xl font-display font-bold text-[#F7F7F8]">
            {workspace.sequenceLabel} ({workspace.accession})
          </h2>
          <div className="text-xs text-neutral-400 font-mono">
            Organism: {workspace.organism} · Input SHA-256: {p?.sha256 ?? 'N/A'}
          </div>
        </header>

        {p && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[#F7F7F8]">1. Protein Biophysical Profile</h3>
            <table className="w-full text-xs font-mono tabular-nums border-collapse">
              <tbody className="divide-y divide-[#17191C]">
                {[
                  ['Sequence length', `${p.length} aa`],
                  ['Molecular weight (average / monoisotopic)', `${p.molecularWeightAvgDa.toFixed(2)} Da / ${p.molecularWeightMonoDa.toFixed(2)} Da`],
                  [`Theoretical pI (${p.pkaScale})`, p.isoelectricPoint.toFixed(2)],
                  [`Net charge at pH ${p.pH.toFixed(1)}`, `${p.netChargeAtPH >= 0 ? '+' : ''}${p.netChargeAtPH.toFixed(2)}`],
                  ['GRAVY (Kyte-Doolittle)', p.gravy.toFixed(3)],
                  ['Instability Index (DIWV)', `${p.instabilityIndex.toFixed(2)} (${p.stabilityClass})`],
                  ['Aliphatic Index', p.aliphaticIndex.toFixed(2)],
                  ['A280 extinction (reduced / oxidized)', `${p.extinctionReduced} / ${p.extinctionOxidized} M⁻¹cm⁻¹`],
                  ['PROSITE consensus motif hits', String(workspace.motifs.length)],
                ].map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-2 text-neutral-400 font-sans">{k}</td>
                    <td className="py-2 text-right text-[#F7F7F8]">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {mut && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-[#F7F7F8]">2. Mutation Analysis Summary</h3>
            <ul className="space-y-1 text-xs font-mono text-neutral-300">
              {mut.mutations.map((d) => (
                <li key={d.mutation.label}>
                  {d.mutation.label}: BLOSUM62 {d.blosum62} · Grantham {d.grantham} ({d.granthamClass}) · ΔHyd {d.deltaHydropathy.toFixed(2)} · ΔMass {d.deltaMassDa.toFixed(2)} Da
                </li>
              ))}
            </ul>
            <p className="text-xs text-amber-200/90 pt-1">{mut.caveat}</p>
          </section>
        )}

        {evo && (
          <section className="space-y-1.5 text-xs text-neutral-300">
            <h3 className="text-sm font-semibold text-[#F7F7F8]">3. Evolutionary Conservation</h3>
            <p>
              {evo.ids.length} aligned sequences ({evo.alignmentLength} columns) · Mean pairwise identity{' '}
              <span className="font-mono">{evo.meanIdentity.toFixed(2)}%</span> · Mean conservation{' '}
              <span className="font-mono">{(evo.meanConservation * 100).toFixed(1)}%</span> · Method: {evo.treeMethod} (Poisson-corrected).
            </p>
          </section>
        )}

        {st && (
          <section className="space-y-1.5 text-xs text-neutral-300">
            <h3 className="text-sm font-semibold text-[#F7F7F8]">4. Structural Geometry</h3>
            <p>
              {workspace.structureLabel} ({st.format}) · {st.residues.length} residues across {st.chains.length} chain(s) ·
              Rg <span className="font-mono">{st.radiusOfGyration.toFixed(2)} Å</span> · SS source: {st.ssSource}
              {workspace.rmsdResult ? ` · Kabsch Cα RMSD: ${workspace.rmsdResult.rmsd.toFixed(3)} Å` : ''}.
            </p>
          </section>
        )}

        <section className="space-y-2 border-t border-[#1F2124] pt-5">
          <h3 className="text-sm font-semibold text-[#F7F7F8]">5. Provenance &amp; Limitations</h3>
          <ul className="list-disc pl-4 space-y-1 text-xs text-neutral-400">
            {(p?.limitations ?? []).map((l, i) => <li key={i}>{l}</li>)}
            <li>Foundation model weights (ESM-2, ESMC, ESMFold, AlphaFold, ProteinMPNN) are not loaded in this runtime; no deep-learning predictions are fabricated.</li>
          </ul>
        </section>

        <section className="space-y-2 border-t border-[#1F2124] pt-5">
          <h3 className="text-sm font-semibold text-[#F7F7F8]">6. Method References</h3>
          <ol className="list-decimal pl-4 space-y-1.5 text-xs text-neutral-400">
            {METHOD_REFERENCES.map((ref) => (
              <li key={ref.id}>
                <span className="text-neutral-300">{ref.authors}</span> ({ref.year}). <em>{ref.title}</em>. {ref.journal} — {ref.usedFor}.
              </li>
            ))}
          </ol>
        </section>
      </article>
    </div>
  );
}
