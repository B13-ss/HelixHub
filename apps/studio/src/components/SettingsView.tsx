import React from 'react';
import { PKA_SCALES, PkaScaleName } from '../bio/constants';
import { WorkspacePreferences } from '../types';

interface SettingsViewProps {
  prefs: WorkspacePreferences;
  onUpdatePrefs: (next: WorkspacePreferences) => void;
  onResetWorkspace: () => void;
}

export function SettingsView({ prefs, onUpdatePrefs, onResetWorkspace }: SettingsViewProps) {
  return (
    <div className="space-y-6 max-w-[820px]">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
          Settings
        </h1>
        <p className="text-sm text-neutral-400 mt-1">
          Configure default biophysical calculation parameters applied across Protein Intelligence, Mutation Analysis, and Workflows.
        </p>
      </div>

      <section className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-6 space-y-5 text-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Default pKa scale</span>
            <select
              value={prefs.pkaScale}
              onChange={(e) => onUpdatePrefs({ ...prefs, pkaScale: e.target.value as PkaScaleName })}
              className="w-full bg-[#050505] border border-[#2C2F34] rounded px-3 py-2 text-xs text-[#F7F7F8]"
            >
              {Object.keys(PKA_SCALES).map((k) => (
                <option key={k} value={k}>
                  {PKA_SCALES[k as PkaScaleName].label} — {PKA_SCALES[k as PkaScaleName].citation}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Default solution pH ({prefs.defaultPH.toFixed(1)})</span>
            <input
              type="range"
              min={1}
              max={13}
              step={0.1}
              value={prefs.defaultPH}
              onChange={(e) => onUpdatePrefs({ ...prefs, defaultPH: Number(e.target.value) })}
              className="w-full accent-[#D1FE17] mt-2"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Hydropathy sliding window ({prefs.hydropathyWindow} aa)</span>
            <input
              type="range"
              min={5}
              max={19}
              step={2}
              value={prefs.hydropathyWindow}
              onChange={(e) => onUpdatePrefs({ ...prefs, hydropathyWindow: Number(e.target.value) })}
              className="w-full accent-[#D1FE17] mt-2"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Structure Cα contact cutoff (Å)</span>
            <input
              type="number"
              min={4}
              max={16}
              step={0.5}
              value={prefs.contactCutoff}
              onChange={(e) => onUpdatePrefs({ ...prefs, contactCutoff: Number(e.target.value) })}
              className="w-full bg-[#050505] border border-[#2C2F34] rounded px-3 py-2 text-xs font-mono text-[#F7F7F8]"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Alignment gap open penalty</span>
            <input
              type="number"
              min={1}
              max={20}
              value={prefs.gapOpen}
              onChange={(e) => onUpdatePrefs({ ...prefs, gapOpen: Number(e.target.value) })}
              className="w-full bg-[#050505] border border-[#2C2F34] rounded px-3 py-2 text-xs font-mono text-[#F7F7F8]"
            />
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-neutral-300 font-medium">Alignment gap extend penalty</span>
            <input
              type="number"
              min={1}
              max={10}
              value={prefs.gapExtend}
              onChange={(e) => onUpdatePrefs({ ...prefs, gapExtend: Number(e.target.value) })}
              className="w-full bg-[#050505] border border-[#2C2F34] rounded px-3 py-2 text-xs font-mono text-[#F7F7F8]"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-[#1F2124] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-neutral-400">
            Preferences persist in local browser storage. Server secrets are managed outside the UI in <strong className="text-neutral-300">Settings &gt; Secrets</strong>.
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="px-3.5 py-2 rounded border border-rose-800/70 text-rose-300 hover:bg-rose-950/50"
          >
            Reset sample workspace
          </button>
        </div>
      </section>
    </div>
  );
}
