import React, { useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { ResearchProject, SavedAnalysisRun } from '../types';

interface ProjectsViewProps {
  projects: ResearchProject[];
  activeProjectId: string;
  runs: SavedAnalysisRun[];
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, description: string) => void;
  onDeleteProject: (id: string) => void;
  onDeleteRun: (id: string) => void;
}

export function ProjectsView({
  projects,
  activeProjectId,
  runs,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onDeleteRun,
}: ProjectsViewProps) {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const activeRuns = runs.filter((r) => r.projectId === activeProjectId);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setErr('Enter a project name.');
      return;
    }
    setErr(null);
    onCreateProject(trimmed, newDesc.trim() || 'Computational protein analysis project');
    setNewName('');
    setNewDesc('');
  };

  const handleExportArchive = () => {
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
    a.download = `helixhub_projects_archive.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-[1200px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
            Projects &amp; Datasets
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Organize saved analyses and SHA-256 input lineage records. Stored locally in your browser with JSON archive export.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportArchive}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#2C2F34] text-xs text-neutral-200 hover:bg-[#17191D]"
        >
          <Download className="w-3.5 h-3.5" />
          Export archive JSON
        </button>
      </div>

      <div className="text-xs text-neutral-400 bg-[#0D0E10] border border-[#1F2124] rounded-lg px-5 py-3">
        Storage note: Multi-tenant PostgreSQL + S3 object storage is planned for Release 1.7.0. In this browser workspace, projects and run records persist via <span className="font-mono text-neutral-300">localStorage</span>.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleCreate} className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
            <div className="text-sm font-semibold text-[#F7F7F8]">Create project</div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name (e.g., Ubiquitin Variant Study)"
              className="w-full rounded bg-[#050505] border border-[#2C2F34] px-3 py-2 text-xs text-[#F7F7F8] focus:outline-none focus:border-[#D1FE17]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full rounded bg-[#050505] border border-[#2C2F34] px-3 py-2 text-xs text-[#F7F7F8] focus:outline-none focus:border-[#D1FE17]"
            />
            {err && <div className="text-xs text-rose-300">{err}</div>}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add project
            </button>
          </form>

          <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg divide-y divide-[#17191C]">
            {projects.map((p) => {
              const count = runs.filter((r) => r.projectId === p.id).length;
              const isSelected = p.id === activeProjectId;
              return (
                <div
                  key={p.id}
                  className={`p-4 flex items-start justify-between gap-3 ${isSelected ? 'bg-[#D1FE17]/8' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProject(p.id)}
                    className="text-left flex-1 min-w-0"
                  >
                    <div className={`text-sm font-medium truncate ${isSelected ? 'text-[#E7FF7A]' : 'text-neutral-200'}`}>
                      {p.name}
                    </div>
                    <div className="text-xs text-neutral-400 mt-0.5 truncate">{p.description}</div>
                    <div className="text-[11px] font-mono text-neutral-500 mt-1">
                      {count} run(s) · {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </button>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Delete project ${p.name}`}
                      onClick={() => onDeleteProject(p.id)}
                      className="p-1.5 text-neutral-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#0D0E10] border border-[#1F2124] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#1F2124] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F7F7F8]">Saved Analysis Runs ({activeRuns.length})</h2>
          </div>
          {activeRuns.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-400">
              No saved runs in this project yet. Use &ldquo;Save run&rdquo; inside Protein Intelligence, Mutation Analysis, Evolutionary Biology, Structure Intelligence, or Scientific Workflows.
            </div>
          ) : (
            <div className="divide-y divide-[#17191C]">
              {activeRuns.map((r) => (
                <div key={r.id} className="p-4 flex items-start justify-between gap-4 hover:bg-[#141619]">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-[#D1FE17] uppercase">{r.kind}</span>
                      <span className="text-neutral-500">·</span>
                      <span className="text-neutral-200 font-medium truncate">{r.title}</span>
                    </div>
                    <div className="text-xs text-neutral-400">{r.summary}</div>
                    <div className="text-[11px] font-mono text-neutral-500">
                      SHA-256: {r.sha256.slice(0, 18)}… · {new Date(r.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete run ${r.title}`}
                    onClick={() => onDeleteRun(r.id)}
                    className="p-1.5 text-neutral-500 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
