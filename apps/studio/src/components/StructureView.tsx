import React, { useMemo, useRef, useState } from 'react';
import { Save, Search, Upload } from 'lucide-react';
import { ANALYTICAL_PERTURBED_PDB, ANALYTICAL_REFERENCE_PDB } from '../bio/samples';
import { computeContactMap, computeKabschRmsd, parseStructureAuto, ResidueNode } from '../bio/structure';
import { ActiveWorkspaceData, WorkspacePreferences } from '../types';
import { ContactMapChart, RamachandranChart } from './ScientificCharts';
import { ColorScheme, StructureViewer3D } from './StructureViewer3D';

interface StructureViewProps {
  workspace: ActiveWorkspaceData;
  prefs: WorkspacePreferences;
  onUpdateWorkspace: (patch: Partial<ActiveWorkspaceData>) => void;
  onSaveRun: (kind: 'structure', title: string, summary: string, sha256: string, payload: Record<string, unknown>) => void;
}

export function StructureView({ workspace, prefs, onUpdateWorkspace, onSaveRun }: StructureViewProps) {
  const [pdbInput, setPdbInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [colorScheme, setColorScheme] = useState<ColorScheme>('ss');
  const [showLabels, setShowLabels] = useState(true);
  const [selectedChain, setSelectedChain] = useState<string>('ALL');
  const [contactCutoff, setContactCutoff] = useState(prefs.contactCutoff);
  const [selectedResidue, setSelectedResidue] = useState<ResidueNode | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [savedFlag, setSavedFlag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const structure = workspace.structure;
  const rmsd = workspace.rmsdResult;

  const contactMap = useMemo(() => {
    if (!structure) return null;
    return computeContactMap(structure, selectedChain, contactCutoff);
  }, [structure, selectedChain, contactCutoff]);

  const loadStructureText = (raw: string, label: string, isComparison = false) => {
    setErrorMsg(null);
    try {
      const parsed = parseStructureAuto(raw);
      if (isComparison) {
        const nextRmsd = structure ? computeKabschRmsd(structure.residues, parsed.residues) : null;
        onUpdateWorkspace({ compareStructureRaw: raw, compareStructure: parsed, rmsdResult: nextRmsd });
      } else {
        const nextRmsd = workspace.compareStructure
          ? computeKabschRmsd(parsed.residues, workspace.compareStructure.residues)
          : null;
        setSelectedResidue(null);
        setSelectedChain('ALL');
        onUpdateWorkspace({
          structureRaw: raw,
          structureLabel: label,
          structure: parsed,
          rmsdResult: nextRmsd,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse structure file.');
    }
  };

  const handleRcsbFetch = async (fmt: 'pdb' | 'cif') => {
    const id = pdbInput.trim().toUpperCase();
    if (!id) {
      setErrorMsg('Enter a 4-character PDB ID (for example, 1UBQ, 1CRN, or 1L2Y).');
      return;
    }
    setFetching(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/pdb/${encodeURIComponent(id)}?format=${fmt}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      loadStructureText(data.content, `RCSB ${data.pdbId}.${fmt}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch from RCSB PDB.');
    } finally {
      setFetching(false);
    }
  };

  const handleFile = async (file: File | undefined, isComparison: boolean) => {
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      setErrorMsg('Structure file exceeds the 3.5 MB interactive limit.');
      return;
    }
    const text = await file.text();
    loadStructureText(text, file.name, isComparison);
  };

  const runBenchmarkSuperposition = () => {
    const ref = parseStructureAuto(ANALYTICAL_REFERENCE_PDB);
    const pert = parseStructureAuto(ANALYTICAL_PERTURBED_PDB);
    const result = computeKabschRmsd(ref.residues, pert.residues);
    onUpdateWorkspace({
      structureRaw: ANALYTICAL_REFERENCE_PDB,
      structureLabel: 'Analytical Helix-Turn-Helix Benchmark',
      structure: ref,
      compareStructureRaw: ANALYTICAL_PERTURBED_PDB,
      compareStructure: pert,
      rmsdResult: result,
    });
    setShowOverlay(true);
  };

  const activeResidues = structure
    ? selectedChain === 'ALL'
      ? structure.residues
      : structure.residues.filter((r) => r.chainId === selectedChain)
    : [];

  return (
    <div className="space-y-6 max-w-[1240px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Structure Intelligence
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            PDB &amp; mmCIF coordinate parsing, interactive 3D backbone viewer, contact maps, Ramachandran dihedrals, and Kabsch/Horn RMSD.
          </p>
        </div>
        <button
          type="button"
          disabled={!structure}
          onClick={() => {
            if (!structure) return;
            onSaveRun(
              'structure',
              `${workspace.structureLabel} (${structure.format})`,
              `${structure.residues.length} residues · ${structure.chains.length} chain(s) · Rg ${structure.radiusOfGyration.toFixed(2)} Å`,
              structure.sha256,
              { format: structure.format, residues: structure.residues.length, rg: structure.radiusOfGyration, rmsd: rmsd?.rmsd }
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

      {/* Loader & RCSB Fetch Bar */}
      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="rcsb-input" className="text-xs text-neutral-400">Fetch RCSB PDB:</label>
            <input
              id="rcsb-input"
              type="text"
              value={pdbInput}
              onChange={(e) => setPdbInput(e.target.value)}
              placeholder="e.g. 1UBQ"
              className="w-24 bg-[#050505] border border-[#2C2F34] rounded px-2.5 py-1.5 text-xs font-mono text-[#F7F7F8] focus:outline-none focus:border-[#D1FE17]"
            />
            <button
              type="button"
              disabled={fetching}
              onClick={() => void handleRcsbFetch('pdb')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D] disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              {fetching ? 'Loading…' : 'PDB'}
            </button>
            <button
              type="button"
              disabled={fetching}
              onClick={() => void handleRcsbFetch('cif')}
              className="px-3 py-1.5 rounded border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D] disabled:opacity-50"
            >
              mmCIF
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".pdb,.ent,.cif,.mmcif"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0], false)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#2C2F34] text-xs text-neutral-300 hover:bg-[#17191D]"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload PDB / mmCIF
            </button>
            <button
              type="button"
              onClick={runBenchmarkSuperposition}
              className="px-3 py-1.5 rounded bg-[#D1FE17]/12 border border-[#D1FE17]/45 text-xs text-[#E7FF7A] hover:bg-[#D1FE17]/20"
            >
              Load analytical RMSD benchmark
            </button>
          </div>
        </div>
        <p className="text-[11px] text-neutral-500">
          Default loaded coordinates are an <strong className="text-neutral-400 font-medium">analytical idealized α-helix-turn-helix geometry</strong> (explicitly synthetic, not an X-ray crystal) for deterministic offline validation. Fetch real experimental structures (e.g., 1UBQ, 1CRN, 1L2Y) from RCSB above.
        </p>
        {errorMsg && (
          <div role="alert" className="rounded-md bg-rose-950/50 border border-rose-800/70 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {structure && (
        <div className="space-y-6">
          {/* Metrics row */}
          <div className="grid grid-cols-2 md:grid-cols-5 border border-[#1F2124] rounded-lg bg-[#0D0E10] divide-y md:divide-y-0 md:divide-x divide-[#1F2124]">
            <div className="p-4">
              <div className="text-xs text-neutral-500">Format / Chains</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#F7F7F8] tabular-nums">
                {structure.format} · {structure.chains.length}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5 truncate" title={structure.method || 'Parsed coordinates'}>
                {structure.method || 'Parsed coordinates'}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Residues / Atoms</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#F7F7F8] tabular-nums">
                {structure.residues.length} / {structure.atoms.length}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">SS: {structure.ssSource.includes('HELIX') ? 'PDB headers' : 'Geometric est.'}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Radius of Gyration</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#D1FE17] tabular-nums">
                {structure.radiusOfGyration.toFixed(2)} Å
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">Disulfides: {structure.disulfides.length}</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Mean B-factor / pLDDT</div>
              <div className="mt-1 font-mono text-xl font-semibold text-[#F7F7F8] tabular-nums">
                {structure.meanBFactor.toFixed(1)}
              </div>
              <div className="text-[11px] text-neutral-500 font-mono tabular-nums mt-0.5">
                {structure.minBFactor.toFixed(1)}–{structure.maxBFactor.toFixed(1)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-neutral-500">Kabsch Cα RMSD</div>
              <div className="mt-1 font-mono text-xl font-semibold text-amber-300 tabular-nums">
                {rmsd ? `${rmsd.rmsd.toFixed(3)} Å` : '—'}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {rmsd ? `${rmsd.alignedPairs} pairs · max ${rmsd.maxDeviation.toFixed(2)} Å` : 'No comparison loaded'}
              </div>
            </div>
          </div>

          {/* 3D Viewer & controls */}
          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[#F7F7F8]">
                {workspace.structureLabel}
                {structure.pdbId && <span className="ml-2 font-mono text-xs text-[#D1FE17]">{structure.pdbId}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 text-neutral-400">
                  Color
                  <select
                    value={colorScheme}
                    onChange={(e) => setColorScheme(e.target.value as ColorScheme)}
                    className="bg-[#050505] border border-[#2C2F34] rounded px-2 py-1 text-neutral-200"
                  >
                    <option value="ss">Secondary Structure</option>
                    <option value="chain">Chain ID</option>
                    <option value="hydropathy">Hydrophobicity</option>
                    <option value="bfactor">B-factor / pLDDT</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-neutral-400 cursor-pointer">
                  <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} className="accent-[#D1FE17]" />
                  Labels
                </label>
                {rmsd && (
                  <label className="flex items-center gap-1.5 text-amber-300 cursor-pointer">
                    <input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} className="accent-amber-400" />
                    RMSD Overlay
                  </label>
                )}
              </div>
            </div>

            <StructureViewer3D
              structure={structure}
              colorScheme={colorScheme}
              showLabels={showLabels}
              overlayCoords={showOverlay ? rmsd?.transformedTargetCoords : null}
              selectedResidue={selectedResidue}
              onSelectResidue={setSelectedResidue}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
              <div className="flex items-center gap-4">
                <span>Cyan: α-helix</span>
                <span>Blue: β-sheet</span>
                <span>Slate: coil</span>
                {rmsd && showOverlay && <span className="text-amber-300">Dashed amber: superposed comparison conformer</span>}
              </div>
              <span className="font-mono text-neutral-500">SHA-256: {structure.sha256.slice(0, 14)}…</span>
            </div>
          </div>

          {/* Contact map + Ramachandran */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#F7F7F8]">Contact Map</h2>
                <div className="flex items-center gap-3 text-xs text-neutral-400">
                  <select
                    aria-label="Chain filter"
                    value={selectedChain}
                    onChange={(e) => setSelectedChain(e.target.value)}
                    className="bg-[#050505] border border-[#2C2F34] rounded px-2 py-1 text-neutral-200"
                  >
                    <option value="ALL">All chains</option>
                    {structure.chains.map((c) => (
                      <option key={c.chainId} value={c.chainId}>Chain {c.chainId} ({c.residueCount})</option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5">
                    Cutoff
                    <input
                      type="number"
                      min={4}
                      max={16}
                      step={0.5}
                      value={contactCutoff}
                      onChange={(e) => setContactCutoff(Number(e.target.value))}
                      className="w-14 bg-[#050505] border border-[#2C2F34] rounded px-1.5 py-1 text-neutral-200 font-mono"
                    />
                    Å
                  </label>
                </div>
              </div>
              {contactMap && <ContactMapChart data={contactMap} onSelectResidue={setSelectedResidue} />}
            </div>

            <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#F7F7F8]">Ramachandran Distribution</h2>
              <RamachandranChart residues={activeResidues} />
            </div>
          </div>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 text-xs text-neutral-400 space-y-1.5">
            <div className="font-medium text-neutral-200">Structural Limitations</div>
            <ul className="list-disc pl-4 space-y-1">
              {structure.limitations.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
