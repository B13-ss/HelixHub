import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Save, Search, Upload } from 'lucide-react';
import { PKA_SCALES, PkaScaleName } from '../bio/constants';
import {
  alignPairwise,
  AlignmentResult,
  analyzeProteinSequence,
  parseFasta,
  scanMotifs,
  validateProteinSequence,
} from '../bio/protein';
import { REFERENCE_PROTEINS } from '../bio/samples';
import { ActiveWorkspaceData, NavSectionId, WorkspacePreferences } from '../types';
import { ChargeCurveChart, CompositionChart, HydropathyChart } from './ScientificCharts';

interface ProteinViewProps {
  workspace: ActiveWorkspaceData;
  prefs: WorkspacePreferences;
  onUpdateWorkspace: (patch: Partial<ActiveWorkspaceData>) => void;
  onSaveRun: (kind: 'protein', title: string, summary: string, sha256: string, payload: Record<string, unknown>) => void;
  onNavigate: (id: NavSectionId) => void;
  onNotify?: (msg: string) => void;
}

type ProteinTab = 'profile' | 'motifs' | 'align';

export function ProteinView({ workspace, prefs, onUpdateWorkspace, onSaveRun, onNavigate, onNotify }: ProteinViewProps) {
  const [tab, setTab] = useState<ProteinTab>('profile');
  const [draftFasta, setDraftFasta] = useState(workspace.rawFasta);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uniprotInput, setUniprotInput] = useState('');
  const [fetching, setFetching] = useState(false);

  const [pkaScale, setPkaScale] = useState<PkaScaleName>(prefs.pkaScale);
  const [pH, setPH] = useState(prefs.defaultPH);
  const [hydropathyWindow, setHydropathyWindow] = useState(prefs.hydropathyWindow);

  const [customMotif, setCustomMotif] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);

  // Pairwise alignment state
  const [seqBInput, setSeqBInput] = useState(REFERENCE_PROTEINS[0].pairComparisonSeq);
  const [alignMode, setAlignMode] = useState<'global' | 'local'>('global');
  const [gapOpen, setGapOpen] = useState(prefs.gapOpen);
  const [gapExtend, setGapExtend] = useState(prefs.gapExtend);
  const [alignError, setAlignError] = useState<string | null>(null);
  const [alignment, setAlignment] = useState<AlignmentResult | null>(() => {
    try {
      const a = workspace.profile?.sequence ?? '';
      if (!a) return null;
      return alignPairwise(a, REFERENCE_PROTEINS[0].pairComparisonSeq, { mode: 'global', gapOpen: 10, gapExtend: 1 });
    } catch {
      return null;
    }
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const runAnalysis = (raw: string, labelOverride?: string, scale = pkaScale, phVal = pH, win = hydropathyWindow) => {
    const validation = validateProteinSequence(raw);
    if (!validation.valid) {
      setErrorMsg(validation.errors.join(' '));
      return;
    }
    setErrorMsg(null);
    const records = parseFasta(raw);
    const first = records[0];
    const profile = analyzeProteinSequence(validation.sequence, {
      pkaScale: scale,
      pH: phVal,
      hydropathyWindow: win,
    });
    const motifRes = scanMotifs(profile.sequence, customMotif);
    onUpdateWorkspace({
      rawFasta: raw,
      sequenceLabel: labelOverride ?? first?.description ?? first?.id ?? 'Custom sequence',
      accession: first?.accession ?? first?.id ?? 'CUSTOM',
      organism: first?.organism ?? 'Not specified',
      profile,
      motifs: motifRes.hits,
    });
  };

  const motifScan = useMemo(() => {
    if (!workspace.profile) return { hits: [], error: undefined };
    return scanMotifs(workspace.profile.sequence, customMotif);
  }, [workspace.profile, customMotif]);

  const handleUniProtFetch = async () => {
    const acc = uniprotInput.trim().toUpperCase();
    if (!acc) {
      setErrorMsg('Enter a UniProt accession (for example, P04637 or P0CG48).');
      return;
    }
    setFetching(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/uniprot/${encodeURIComponent(acc)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setDraftFasta(data.fasta);
      runAnalysis(data.fasta);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch UniProt entry.');
    } finally {
      setFetching(false);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setErrorMsg('FASTA file exceeds the 1 MB interactive upload limit.');
      return;
    }
    const text = await file.text();
    setDraftFasta(text);
    runAnalysis(text, file.name.replace(/\.(fasta|fa|faa|txt)$/i, ''));
  };

  const handleAlign = () => {
    setAlignError(null);
    if (!workspace.profile) {
      setAlignError('Analyze a valid reference sequence first.');
      return;
    }
    const valB = validateProteinSequence(seqBInput);
    if (!valB.valid) {
      setAlignError(valB.errors.join(' '));
      return;
    }
    try {
      const result = alignPairwise(workspace.profile.sequence, valB.sequence, {
        mode: alignMode,
        gapOpen,
        gapExtend,
      });
      setAlignment(result);
    } catch (err) {
      setAlignError(err instanceof Error ? err.message : 'Alignment failed.');
    }
  };

  const profile = workspace.profile;

  return (
    <div className="space-y-6 max-w-[1240px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Protein Intelligence
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Deterministic FASTA validation, biophysical profiling, PROSITE motif scanning, and BLOSUM62 pairwise alignment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!profile}
            onClick={async () => {
              if (!profile) return;
              try {
                await navigator.clipboard.writeText(profile.sha256);
                setCopiedSha(true);
                onNotify?.('Copied SHA-256 digest to clipboard');
                setTimeout(() => setCopiedSha(false), 1800);
              } catch {
                onNotify?.('Clipboard permission unavailable');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2C2F34] text-xs font-medium text-neutral-300 hover:bg-[#17191D] disabled:opacity-50 whitespace-nowrap"
          >
            {copiedSha ? <Check className="w-3.5 h-3.5 text-[#D1FE17]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSha ? 'SHA copied' : 'Copy SHA-256'}
          </button>
          <button
            type="button"
            disabled={!profile}
            onClick={() => {
              if (!profile) return;
              onSaveRun(
                'protein',
                `${workspace.sequenceLabel} (${profile.length} aa)`,
                `MW ${(profile.molecularWeightAvgDa / 1000).toFixed(2)} kDa · pI ${profile.isoelectricPoint.toFixed(2)} · GRAVY ${profile.gravy.toFixed(3)}`,
                profile.sha256,
                { accession: workspace.accession, length: profile.length, mw: profile.molecularWeightAvgDa, pI: profile.isoelectricPoint, gravy: profile.gravy }
              );
              setSavedFeedback(true);
              setTimeout(() => setSavedFeedback(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2C2F34] text-xs font-medium text-neutral-200 hover:bg-[#17191D] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {savedFeedback ? 'Saved to project' : 'Save run'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('mutation')}
            className="px-3.5 py-2 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00] whitespace-nowrap"
          >
            Analyze mutations
          </button>
        </div>
      </div>

      {/* Input Console */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-neutral-500 mr-1">Canonical references:</span>
            {REFERENCE_PROTEINS.map((ref) => (
              <button
                key={ref.id}
                type="button"
                onClick={() => {
                  setDraftFasta(ref.fasta);
                  setSeqBInput(ref.pairComparisonSeq);
                  runAnalysis(ref.fasta, ref.name);
                }}
                className={`px-2.5 py-1 rounded text-xs transition-colors whitespace-nowrap ${
                  workspace.accession === ref.accession
                    ? 'bg-[#D1FE17]/12 text-[#E7FF7A] border border-[#D1FE17]/45'
                    : 'bg-[#141619] text-neutral-300 border border-[#23262B] hover:border-neutral-500'
                }`}
              >
                {ref.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".fasta,.fa,.faa,.txt"
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#2C2F34] text-xs text-neutral-300 hover:bg-[#17191D] whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload FASTA
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 space-y-2">
            <label htmlFor="fasta-input" className="block text-xs text-neutral-400">
              FASTA or raw amino acid sequence
            </label>
            <textarea
              id="fasta-input"
              value={draftFasta}
              onChange={(e) => setDraftFasta(e.target.value)}
              rows={4}
              spellCheck={false}
              className="w-full rounded-md bg-[#050505] border border-[#26292E] px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#D1FE17]"
              placeholder=">sp|P0CG48|UBB_HUMAN&#10;MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG"
            />
          </div>

          <div className="lg:col-span-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <label htmlFor="uniprot-fetch" className="block text-xs text-neutral-400">
                Fetch live UniProt entry
              </label>
              <div className="flex gap-2">
                <input
                  id="uniprot-fetch"
                  type="text"
                  value={uniprotInput}
                  onChange={(e) => setUniprotInput(e.target.value)}
                  placeholder="e.g. P04637"
                  className="flex-1 min-w-0 rounded-md bg-[#050505] border border-[#26292E] px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#D1FE17]"
                />
                <button
                  type="button"
                  disabled={fetching}
                  onClick={() => void handleUniProtFetch()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#2C2F34] text-xs font-medium text-neutral-200 hover:bg-[#17191D] disabled:opacity-50 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" />
                  {fetching ? 'Fetching…' : 'Fetch'}
                </button>
              </div>
              <p className="text-[11px] text-neutral-500">
                Queries <span className="font-mono">rest.uniprot.org</span> via allowlisted backend proxy.
              </p>
            </div>

            <button
              type="button"
              onClick={() => runAnalysis(draftFasta)}
              className="w-full py-2.5 px-4 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00] transition-colors"
            >
              Validate &amp; analyze sequence
            </button>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-md bg-rose-950/50 border border-rose-800/70 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Sub-navigation Tabs */}
      <div role="tablist" aria-label="Protein analysis views" className="flex items-center gap-1 border-b border-[#1F2124]">
        {[
          { id: 'profile', label: 'Biophysical Profile' },
          { id: 'motifs', label: `Motifs (${motifScan.hits.length})` },
          { id: 'align', label: 'Pairwise Alignment' },
        ].map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as ProteinTab)}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'border-[#D1FE17] text-[#D1FE17]'
                : 'border-transparent text-neutral-400 hover:text-[#F7F7F8]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {profile && tab === 'profile' && (
        <div className="space-y-6">
          {/* Sequence metadata & interactive calculation controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-400 bg-[#0D0E10] border border-[#1F2124] rounded-lg px-5 py-3.5">
            <div className="space-y-0.5">
              <div className="text-neutral-200 font-medium">
                {workspace.sequenceLabel} · <span className="font-mono text-[#D1FE17]">{workspace.accession}</span> · {workspace.organism}
              </div>
              <div className="font-mono text-[11px] text-neutral-500">
                SHA-256: {profile.sha256.slice(0, 24)}… · {profile.engineVersion}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2">
                <span>pKa scale</span>
                <select
                  value={pkaScale}
                  onChange={(e) => {
                    const next = e.target.value as PkaScaleName;
                    setPkaScale(next);
                    runAnalysis(workspace.rawFasta, workspace.sequenceLabel, next, pH, hydropathyWindow);
                  }}
                  className="bg-[#050505] border border-[#2C2F34] rounded px-2 py-1 text-neutral-200 text-xs"
                >
                  {Object.keys(PKA_SCALES).map((k) => (
                    <option key={k} value={k}>{PKA_SCALES[k as PkaScaleName].label}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <span>pH</span>
                <input
                  type="range"
                  min={1}
                  max={13}
                  step={0.1}
                  value={pH}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setPH(next);
                    runAnalysis(workspace.rawFasta, workspace.sequenceLabel, pkaScale, next, hydropathyWindow);
                  }}
                  className="w-20 accent-[#D1FE17]"
                />
                <span className="font-mono tabular-nums text-neutral-200 w-7">{pH.toFixed(1)}</span>
              </label>
              <label className="flex items-center gap-2">
                <span>Window</span>
                <input
                  type="range"
                  min={5}
                  max={19}
                  step={2}
                  value={hydropathyWindow}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setHydropathyWindow(next);
                    runAnalysis(workspace.rawFasta, workspace.sequenceLabel, pkaScale, pH, next);
                  }}
                  className="w-16 accent-[#D1FE17]"
                />
                <span className="font-mono tabular-nums text-neutral-200 w-5">{hydropathyWindow}</span>
              </label>
            </div>
          </div>

          {/* Primary Metrics Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 border border-[#1F2124] rounded-lg bg-[#0D0E10] divide-y md:divide-y-0 md:divide-x divide-[#1F2124]">
            <div className="p-5">
              <div className="text-xs text-neutral-500">Length</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">
                {profile.length} <span className="text-xs font-normal text-neutral-500">aa</span>
              </div>
              <div className="mt-1 text-xs text-neutral-400 font-mono tabular-nums">
                Aromaticity {(profile.aromaticity * 100).toFixed(1)}%
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-neutral-500">Molecular weight (avg)</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">
                {(profile.molecularWeightAvgDa / 1000).toFixed(3)} <span className="text-xs font-normal text-neutral-500">kDa</span>
              </div>
              <div className="mt-1 text-xs text-neutral-400 font-mono tabular-nums">
                Mono: {profile.molecularWeightMonoDa.toFixed(2)} Da
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-neutral-500">Theoretical pI ({profile.pkaScale})</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#D1FE17] tabular-nums">
                {profile.isoelectricPoint.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-neutral-400 font-mono tabular-nums">
                Charge@pH {profile.pH.toFixed(1)}: {profile.netChargeAtPH >= 0 ? '+' : ''}{profile.netChargeAtPH.toFixed(2)}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-neutral-500">GRAVY / Instability</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-[#F7F7F8] tabular-nums">
                {profile.gravy.toFixed(3)}
              </div>
              <div className="mt-1 text-xs text-neutral-400 font-mono tabular-nums">
                II {profile.instabilityIndex.toFixed(1)} · {profile.stabilityClass}
              </div>
            </div>
          </div>

          {/* Secondary biophysical readout row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-4">
              <div className="text-neutral-500">Extinction coefficient A280 (reduced)</div>
              <div className="mt-1 font-mono text-lg text-[#F7F7F8] tabular-nums">
                {profile.extinctionReduced.toLocaleString()} M⁻¹cm⁻¹
              </div>
              <div className="text-neutral-500 font-mono tabular-nums mt-0.5">
                Abs 0.1% (1 g/L) = {profile.abs01Reduced.toFixed(3)}
              </div>
            </div>
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-4">
              <div className="text-neutral-500">Extinction coefficient A280 (oxidized Cys)</div>
              <div className="mt-1 font-mono text-lg text-[#F7F7F8] tabular-nums">
                {profile.extinctionOxidized.toLocaleString()} M⁻¹cm⁻¹
              </div>
              <div className="text-neutral-500 font-mono tabular-nums mt-0.5">
                Abs 0.1% (1 g/L) = {profile.abs01Oxidized.toFixed(3)}
              </div>
            </div>
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-4">
              <div className="text-neutral-500">Aliphatic Index (Ikai 1980)</div>
              <div className="mt-1 font-mono text-lg text-[#F7F7F8] tabular-nums">
                {profile.aliphaticIndex.toFixed(2)}
              </div>
              <div className="text-neutral-500 mt-0.5">
                Relative volume of Ala, Val, Ile, Leu side chains
              </div>
            </div>
          </div>

          {/* Plots */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5">
              <HydropathyChart data={profile.hydropathyProfile} windowSize={profile.hydropathyWindow} />
            </div>
            <div className="lg:col-span-5 bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5">
              <ChargeCurveChart curve={profile.chargeCurve} pI={profile.isoelectricPoint} currentPH={profile.pH} />
            </div>
          </div>

          {/* Amino Acid Composition */}
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#F7F7F8]">Amino Acid Composition</h2>
              <button
                type="button"
                onClick={() => {
                  const csv = [
                    'AA,Three,Name,Category,Count,Percent,KyteDoolittle',
                    ...profile.composition.map((r) => `${r.aa},${r.three},${r.full},${r.category},${r.count},${r.percent.toFixed(3)},${r.hydropathy}`),
                  ].join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${workspace.accession}_composition.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 text-xs text-[#D1FE17] hover:text-[#D1FE17]"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
            <CompositionChart rows={profile.composition} />
          </div>

          {/* Warnings & Scientific Limitations */}
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
            <div className="space-y-2">
              <div className="font-medium text-neutral-200">Sequence Warnings</div>
              {profile.warnings.length === 0 ? (
                <p className="text-neutral-500">No sequence warnings raised for this chain.</p>
              ) : (
                <ul className="space-y-1.5 text-amber-200/90 list-disc pl-4">
                  {profile.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="space-y-2">
              <div className="font-medium text-neutral-200">Methodological Limitations</div>
              <ul className="space-y-1.5 text-neutral-400 list-disc pl-4">
                {profile.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {profile && tab === 'motifs' && (
        <div className="space-y-5">
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#F7F7F8]">PROSITE Consensus Motif Scanner</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Scans 10 canonical PTM, kinase phosphorylation, binding, and targeting patterns. Short motifs carry a high false-positive rate without localization or structural context.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="custom-motif" className="text-xs text-neutral-400">Custom regex:</label>
                <input
                  id="custom-motif"
                  type="text"
                  value={customMotif}
                  onChange={(e) => setCustomMotif(e.target.value)}
                  placeholder="e.g. K.{2}E"
                  className="bg-[#050505] border border-[#2C2F34] rounded px-2.5 py-1.5 text-xs font-mono text-neutral-200 w-36 focus:outline-none focus:border-[#D1FE17]"
                />
              </div>
            </div>
            {motifScan.error && (
              <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 px-3 py-2 rounded">
                {motifScan.error}
              </div>
            )}
          </div>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg overflow-hidden">
            {motifScan.hits.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">
                No built-in PROSITE or custom motif matches detected in this {profile.length}-residue sequence.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1F2124] text-neutral-500 text-left">
                    <th className="py-2.5 px-4 font-medium">ID</th>
                    <th className="py-2.5 px-4 font-medium">Motif</th>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium">Span</th>
                    <th className="py-2.5 px-4 font-medium">Matched</th>
                    <th className="py-2.5 px-4 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17191C]">
                  {motifScan.hits.map((h, i) => (
                    <tr key={`${h.motifId}-${h.start}-${i}`} className="hover:bg-[#141619]">
                      <td className="py-2.5 px-4 font-mono text-[#D1FE17]">{h.motifId}</td>
                      <td className="py-2.5 px-4 text-neutral-200 font-medium">{h.name}</td>
                      <td className="py-2.5 px-4 text-neutral-400">{h.category}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-neutral-300">{h.start}–{h.end}</td>
                      <td className="py-2.5 px-4 font-mono text-amber-300">{h.matched}</td>
                      <td className="py-2.5 px-4 text-neutral-400 max-w-sm">{h.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5">
            <div className="text-xs text-neutral-400 mb-3">Formatted sequence map (1-based coordinates)</div>
            <pre className="text-xs font-mono text-neutral-200 leading-relaxed overflow-x-auto bg-[#050505] p-4 rounded border border-[#1D1F23]">
              {Array.from({ length: Math.ceil(profile.sequence.length / 60) }, (_, block) => {
                const start = block * 60;
                const chunk = profile.sequence.slice(start, start + 60);
                const grouped = chunk.match(/.{1,10}/g)?.join(' ') ?? '';
                return `${String(start + 1).padStart(4, ' ')}  ${grouped}`;
              }).join('\n')}
            </pre>
          </div>
        </div>
      )}

      {profile && tab === 'align' && (
        <div className="space-y-5">
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#F7F7F8]">Pairwise Sequence Alignment (BLOSUM62)</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Exact affine-gap Gotoh dynamic programming for Needleman-Wunsch (global) or Smith-Waterman (local) alignment.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <select
                  aria-label="Alignment mode"
                  value={alignMode}
                  onChange={(e) => setAlignMode(e.target.value as 'global' | 'local')}
                  className="bg-[#050505] border border-[#2C2F34] rounded px-2.5 py-1.5 text-neutral-200"
                >
                  <option value="global">Global (Needleman-Wunsch)</option>
                  <option value="local">Local (Smith-Waterman)</option>
                </select>
                <label className="flex items-center gap-1.5 text-neutral-400">
                  Gap open
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={gapOpen}
                    onChange={(e) => setGapOpen(Number(e.target.value))}
                    className="w-12 bg-[#050505] border border-[#2C2F34] rounded px-2 py-1 text-neutral-200 font-mono"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-neutral-400">
                  Extend
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={gapExtend}
                    onChange={(e) => setGapExtend(Number(e.target.value))}
                    className="w-12 bg-[#050505] border border-[#2C2F34] rounded px-2 py-1 text-neutral-200 font-mono"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="align-seq-b" className="block text-xs text-neutral-400">
                Comparison sequence B (FASTA or raw)
              </label>
              <textarea
                id="align-seq-b"
                value={seqBInput}
                onChange={(e) => setSeqBInput(e.target.value)}
                rows={3}
                spellCheck={false}
                className="w-full rounded-md bg-[#050505] border border-[#26292E] px-3 py-2 text-xs font-mono text-neutral-200 focus:outline-none focus:border-[#D1FE17]"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleAlign}
                className="px-4 py-2 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00]"
              >
                Run alignment
              </button>
              {alignError && <span className="text-xs text-rose-300">{alignError}</span>}
            </div>
          </div>

          {alignment && (
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs border-b border-[#1F2124] pb-4">
                <div>
                  <div className="text-neutral-500">BLOSUM62 Score</div>
                  <div className="font-mono text-xl text-[#F7F7F8] tabular-nums">{alignment.score.toFixed(0)}</div>
                </div>
                <div>
                  <div className="text-neutral-500">Identity</div>
                  <div className="font-mono text-xl text-[#D1FE17] tabular-nums">{alignment.percentIdentity.toFixed(2)}%</div>
                  <div className="text-neutral-500 font-mono tabular-nums">{alignment.identicalCount} / {alignment.alignedLength}</div>
                </div>
                <div>
                  <div className="text-neutral-500">Similarity (BLOSUM &gt; 0)</div>
                  <div className="font-mono text-xl text-[#F7F7F8] tabular-nums">{alignment.percentSimilarity.toFixed(2)}%</div>
                  <div className="text-neutral-500 font-mono tabular-nums">{alignment.similarCount} / {alignment.alignedLength}</div>
                </div>
                <div>
                  <div className="text-neutral-500">Gaps</div>
                  <div className="font-mono text-xl text-[#F7F7F8] tabular-nums">{alignment.gapCount}</div>
                  <div className="text-neutral-500 font-mono tabular-nums">A:{alignment.startA}-{alignment.endA} B:{alignment.startB}-{alignment.endB}</div>
                </div>
              </div>

              <pre className="text-xs font-mono leading-relaxed overflow-x-auto bg-[#050505] p-4 rounded border border-[#1D1F23] text-neutral-200">
                {Array.from({ length: Math.ceil(alignment.alignedLength / 60) }, (_, blk) => {
                  const s = blk * 60;
                  const aChunk = alignment.alignedA.slice(s, s + 60);
                  const mChunk = alignment.midline.slice(s, s + 60);
                  const bChunk = alignment.alignedB.slice(s, s + 60);
                  return `A ${String(s + 1).padStart(4, ' ')}  ${aChunk}\n        ${mChunk}\nB ${String(s + 1).padStart(4, ' ')}  ${bChunk}`;
                }).join('\n\n')}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
