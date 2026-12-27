/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Menu, Search } from 'lucide-react';
import { analyzeEvolution } from './bio/evolution';
import { analyzeMutations } from './bio/mutation';
import { analyzeProteinSequence, parseFasta, scanMotifs } from './bio/protein';
import {
  ANALYTICAL_PERTURBED_PDB,
  ANALYTICAL_REFERENCE_PDB,
  REFERENCE_PROTEINS,
  ReferenceProtein,
  SAMPLE_MSA_FASTA,
} from './bio/samples';
import { computeKabschRmsd, parseStructureAuto } from './bio/structure';
import { CommandPalette } from './components/CommandPalette';
import { VerticalAIView } from './components/VerticalAIView';
import { EvolutionView } from './components/EvolutionView';
import { ModelLibraryView } from './components/ModelLibraryView';
import { MutationView } from './components/MutationView';
import { OverviewView } from './components/OverviewView';
import { PlannedDomainView } from './components/PlannedDomainView';
import { ProjectsView } from './components/ProjectsView';
import { ToastHost, ToastMessage } from './components/ToastHost';
import { ProteinView } from './components/ProteinView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StructureView } from './components/StructureView';
import { TrainingLabView } from './components/TrainingLabView';
import { WorkflowView } from './components/WorkflowView';
import {
  ActiveWorkspaceData,
  NAV_ITEMS,
  NavSectionId,
  ResearchProject,
  SavedAnalysisRun,
  WorkspacePreferences,
} from './types';

const STORAGE_PREFS = 'helixhub_prefs_v1';
const STORAGE_PROJECTS = 'helixhub_projects_v1';
const STORAGE_RUNS = 'helixhub_runs_v1';

const DEFAULT_PREFS: WorkspacePreferences = {
  pkaScale: 'EMBOSS',
  defaultPH: 7.4,
  hydropathyWindow: 9,
  contactCutoff: 8.0,
  gapOpen: 10,
  gapExtend: 1,
};

function createInitialWorkspace(prefs: WorkspacePreferences): ActiveWorkspaceData {
  const ref = REFERENCE_PROTEINS[0];
  const parsed = parseFasta(ref.fasta)[0];
  const profile = analyzeProteinSequence(parsed.sequence, {
    pkaScale: prefs.pkaScale,
    pH: prefs.defaultPH,
    hydropathyWindow: prefs.hydropathyWindow,
  });
  const motifs = scanMotifs(parsed.sequence).hits;
  const mutationResult = analyzeMutations(parsed.sequence, ref.defaultMutations, {
    pkaScale: prefs.pkaScale,
    pH: prefs.defaultPH,
  });
  const evolutionResult = analyzeEvolution(SAMPLE_MSA_FASTA, 'Neighbor-Joining');
  const structure = parseStructureAuto(ANALYTICAL_REFERENCE_PDB);
  const compareStructure = parseStructureAuto(ANALYTICAL_PERTURBED_PDB);
  const rmsdResult = computeKabschRmsd(structure.residues, compareStructure.residues);

  return {
    sequenceLabel: ref.name,
    accession: ref.accession,
    organism: ref.organism,
    rawFasta: ref.fasta,
    profile,
    motifs,
    mutationsInput: ref.defaultMutations,
    mutationResult,
    msaFasta: SAMPLE_MSA_FASTA,
    evolutionResult,
    structureRaw: ANALYTICAL_REFERENCE_PDB,
    structureLabel: 'Analytical Helix-Turn-Helix Benchmark',
    structure,
    compareStructureRaw: ANALYTICAL_PERTURBED_PDB,
    compareStructure,
    rmsdResult,
    lastWorkflowRun: null,
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [active, setActive] = useState<NavSectionId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [refSwitchKey, setRefSwitchKey] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [prefs, setPrefs] = useState<WorkspacePreferences>(() =>
    loadJson<WorkspacePreferences>(STORAGE_PREFS, DEFAULT_PREFS)
  );
  const [projects, setProjects] = useState<ResearchProject[]>(() =>
    loadJson<ResearchProject[]>(STORAGE_PROJECTS, [
      {
        id: 'proj_default',
        name: 'Protein Intelligence Validation',
        description: 'Canonical reference targets (Ubiquitin, Crambin, Insulin, Trp-cage)',
        createdAt: new Date().toISOString(),
      },
    ])
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(projects[0]?.id ?? 'proj_default');
  const [runs, setRuns] = useState<SavedAnalysisRun[]>(() =>
    loadJson<SavedAnalysisRun[]>(STORAGE_RUNS, [])
  );
  const [workspace, setWorkspace] = useState<ActiveWorkspaceData>(() =>
    createInitialWorkspace(prefs)
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
    } catch {
      // Ignore quota errors
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECTS, JSON.stringify(projects));
    } catch {
      // Ignore quota errors
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RUNS, JSON.stringify(runs));
    } catch {
      // Ignore quota errors
    }
  }, [runs]);

  const updateWorkspace = (patch: Partial<ActiveWorkspaceData>) => {
    setWorkspace((prev) => ({ ...prev, ...patch }));
  };

  const notify = useCallback((text: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveRun = (
    kind: SavedAnalysisRun['kind'],
    title: string,
    summary: string,
    sha256: string,
    payload: Record<string, unknown>
  ) => {
    const newRun: SavedAnalysisRun = {
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      projectId: activeProjectId,
      createdAt: new Date().toISOString(),
      kind,
      title,
      summary,
      sha256,
      payload,
    };
    setRuns((prev) => [newRun, ...prev]);
    notify(`Saved ${kind} run to project`);
  };

  const handleSwitchReference = useCallback(
    (ref: ReferenceProtein) => {
      const parsed = parseFasta(ref.fasta)[0];
      const profile = analyzeProteinSequence(parsed.sequence, {
        pkaScale: prefs.pkaScale,
        pH: prefs.defaultPH,
        hydropathyWindow: prefs.hydropathyWindow,
      });
      const motifs = scanMotifs(parsed.sequence).hits;
      const mutationResult = analyzeMutations(parsed.sequence, ref.defaultMutations, {
        pkaScale: prefs.pkaScale,
        pH: prefs.defaultPH,
      });
      setWorkspace((prev) => ({
        ...prev,
        sequenceLabel: ref.name,
        accession: ref.accession,
        organism: ref.organism,
        rawFasta: ref.fasta,
        profile,
        motifs,
        mutationsInput: ref.defaultMutations,
        mutationResult,
      }));
      setRefSwitchKey((k) => k + 1);
      notify(`Switched target to ${ref.name} (${ref.accession})`);
    },
    [notify, prefs.defaultPH, prefs.hydropathyWindow, prefs.pkaScale]
  );

  const handleCopyDigest = useCallback(async () => {
    const hash = workspace.profile?.sha256;
    if (!hash) {
      notify('No active sequence digest available');
      return;
    }
    try {
      await navigator.clipboard.writeText(hash);
      notify('Copied SHA-256 digest to clipboard');
    } catch {
      notify('Clipboard permission unavailable');
    }
  }, [notify, workspace.profile?.sha256]);

  const handleCopyFasta = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(workspace.rawFasta);
      notify(`Copied ${workspace.accession} FASTA to clipboard`);
    } catch {
      notify('Clipboard permission unavailable');
    }
  }, [notify, workspace.accession, workspace.rawFasta]);

  const handleExportArchive = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      schema: 'helixhub-archive/1.4.0',
      projects,
      runs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'helixhub_projects_archive.json';
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported helixhub_projects_archive.json');
  }, [notify, projects, runs]);

  const handleCreateProject = (name: string, description: string) => {
    const proj: ResearchProject = {
      id: `proj_${Date.now()}`,
      name,
      description,
      createdAt: new Date().toISOString(),
    };
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    notify(`Created project "${name}"`);
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (id === activeProjectId && next[0]) setActiveProjectId(next[0].id);
      return next;
    });
    setRuns((prev) => prev.filter((r) => r.projectId !== id));
    notify('Removed project and associated runs');
  };

  const handleDeleteRun = (id: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== id));
    notify('Removed saved run');
  };

  const activeNav = NAV_ITEMS.find((i) => i.id === active);
  const activeProject = projects.find((p) => p.id === activeProjectId);

  return (
    <div className="min-h-screen flex bg-[#050505] text-[#F7F7F8]">
      <Sidebar
        active={active}
        onSelect={setActive}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean restrained studio top header */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 bg-[#050505]/92 backdrop-blur border-b border-[#1F2124]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-neutral-300 hover:text-white rounded"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-[#F7F7F8] truncate">
              {activeNav?.label ?? 'Overview'}
            </div>
            <span className="hidden sm:inline text-neutral-600" aria-hidden="true">/</span>
            <div className="hidden sm:block text-xs text-neutral-400 truncate max-w-[260px]">
              {activeProject?.name ?? 'Default Project'}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-md border border-[#1F2124] bg-[#0D0E10] text-xs text-neutral-400 hover:border-[#2C2F34] hover:text-[#F7F7F8] transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Jump or switch target</span>
              <span className="hidden sm:inline font-mono text-[10px] text-neutral-500 border border-[#2C2F34] rounded px-1 py-px">
                ⌘K
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden lg:inline text-xs font-mono text-neutral-500 hover:text-[#D1FE17] transition-colors whitespace-nowrap"
              title="Click to switch active target"
            >
              {workspace.accession} · {workspace.profile?.length ?? 0} aa
            </button>
            <button
              type="button"
              onClick={() => setActive('vertical_ai')}
              className="px-3.5 py-1.5 rounded-md border border-[#2C2F34] text-xs font-medium text-[#F7F7F8] hover:border-[#D1FE17] hover:text-[#D1FE17] transition-colors whitespace-nowrap"
            >
              Vertical AI
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {active === 'overview' && (
            <OverviewView
              workspace={workspace}
              onNavigate={setActive}
              savedRunCount={runs.length}
              projectCount={projects.length}
              recentRuns={runs}
              onOpenCommandPalette={() => setPaletteOpen(true)}
              onCopyDigest={() => void handleCopyDigest()}
            />
          )}
          {active === 'protein' && (
            <ProteinView
              key={`protein-${refSwitchKey}`}
              workspace={workspace}
              prefs={prefs}
              onUpdateWorkspace={updateWorkspace}
              onSaveRun={handleSaveRun}
              onNavigate={setActive}
              onNotify={notify}
            />
          )}
          {active === 'mutation' && (
            <MutationView
              key={`mutation-${refSwitchKey}`}
              workspace={workspace}
              prefs={prefs}
              onUpdateWorkspace={updateWorkspace}
              onSaveRun={handleSaveRun}
              onNavigate={setActive}
            />
          )}
          {active === 'evolution' && (
            <EvolutionView
              workspace={workspace}
              onUpdateWorkspace={updateWorkspace}
              onSaveRun={handleSaveRun}
            />
          )}
          {active === 'structure' && (
            <StructureView
              workspace={workspace}
              prefs={prefs}
              onUpdateWorkspace={updateWorkspace}
              onSaveRun={handleSaveRun}
            />
          )}
          {active === 'workflows' && (
            <WorkflowView
              workspace={workspace}
              prefs={prefs}
              onUpdateWorkspace={updateWorkspace}
              onSaveRun={handleSaveRun}
              onNavigate={setActive}
            />
          )}
          {active === 'vertical_ai' && <VerticalAIView />}
          {active === 'models' && <ModelLibraryView />}
          {active === 'training_lab' && <TrainingLabView />}
          {active === 'projects' && (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              runs={runs}
              onSelectProject={setActiveProjectId}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onDeleteRun={handleDeleteRun}
            />
          )}
          {active === 'reports' && <ReportsView workspace={workspace} onNotify={notify} />}
          {active === 'settings' && (
            <SettingsView
              prefs={prefs}
              onUpdatePrefs={setPrefs}
              onResetWorkspace={() => {
                setPrefs(DEFAULT_PREFS);
                setWorkspace(createInitialWorkspace(DEFAULT_PREFS));
                setRefSwitchKey((k) => k + 1);
                notify('Workspace reset to Human Ubiquitin benchmark');
              }}
            />
          )}
          {(active === 'genomics' ||
            active === 'transcriptomics' ||
            active === 'singlecell' ||
            active === 'drugdiscovery') && (
            <PlannedDomainView domain={active} onNavigate={setActive} />
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActive}
        onSelectReference={handleSwitchReference}
        onCopyDigest={() => void handleCopyDigest()}
        onCopyFasta={() => void handleCopyFasta()}
        onExportArchive={handleExportArchive}
        activeAccession={workspace.accession}
      />

      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
