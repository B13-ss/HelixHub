import React from 'react';
import {
  Activity,
  Box,
  Cpu,
  Dna,
  FileBarChart2,
  FlaskConical,
  GraduationCap,
  FolderKanban,
  GitBranch,
  GitCompareArrows,
  Layers,
  LayoutDashboard,
  Network,
  Settings,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import { NAV_ITEMS, NavSectionId } from '../types';

const ICONS: Record<NavSectionId, React.FC<{ className?: string }>> = {
  overview: LayoutDashboard,
  protein: Activity,
  mutation: GitCompareArrows,
  evolution: GitBranch,
  structure: Box,
  workflows: Workflow,
  vertical_ai: Sparkles,
  models: Cpu,
  training_lab: GraduationCap,
  projects: FolderKanban,
  reports: FileBarChart2,
  settings: Settings,
  genomics: Dna,
  transcriptomics: Layers,
  singlecell: Network,
  drugdiscovery: FlaskConical,
};

export function HelixMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Orbital arc inspired by the attached HelixHub emblem */}
      <ellipse
        cx="20"
        cy="20"
        rx="17"
        ry="6.5"
        transform="rotate(-24 20 20)"
        stroke="#D1FE17"
        strokeWidth="1.75"
      />
      <circle cx="33.5" cy="14" r="2.3" fill="#D1FE17" />
      {/* Stylized H helix ribbon bars */}
      <path d="M11 9.5L16 7.5V32.5L11 30.5V9.5Z" fill="#F7F7F8" />
      <path d="M24 9.5L29 7.5V32.5L24 30.5V9.5Z" fill="#F7F7F8" />
      <path
        d="M11 22.5C16.5 22.5 18 16 29 16V20.2C20.5 20.2 19 26.2 11 26.2V22.5Z"
        fill="#D1FE17"
      />
    </svg>
  );
}

interface SidebarProps {
  active: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const GROUPS = [
  'Workspace',
  'Protein & Structural',
  'Automation & AI',
  'Planned Domains',
] as const;

export function Sidebar({ active, onSelect, mobileOpen, onCloseMobile }: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#08080A] border-r border-[#1F2124]">
      <div className="flex items-center justify-between px-4 h-14 border-b border-[#1F2124] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('overview');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D1FE17] rounded"
        >
          <HelixMark className="w-6 h-6 shrink-0" />
          <span className="font-display text-[17px] font-extrabold tracking-tight text-[#F7F7F8]">
            Helix<span className="font-normal text-[#A3A8B0]">Hub</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-neutral-400 hover:text-[#F7F7F8] rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Primary navigation">
        {GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group);
          return (
            <div key={group}>
              <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-neutral-500">
                {group}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = ICONS[item.id];
                  const isActive = active === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(item.id);
                          onCloseMobile();
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[13px] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D1FE17] ${
                          isActive
                            ? 'bg-[#D1FE17] text-[#050505] font-semibold'
                            : item.implemented
                              ? 'text-neutral-300 hover:bg-[#141619] hover:text-[#F7F7F8]'
                              : 'text-neutral-500 hover:bg-[#101214] hover:text-neutral-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive
                                ? 'text-[#050505]'
                                : item.implemented
                                  ? 'text-neutral-400'
                                  : 'text-neutral-600'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {!item.implemented && (
                          <span className={`text-[11px] font-mono shrink-0 ${isActive ? 'text-[#050505]/70' : 'text-neutral-600'}`}>
                            Planned
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="px-4 py-3 border-t border-[#1F2124] text-[11px] text-neutral-500 font-mono tabular-nums whitespace-nowrap truncate shrink-0">
        v1.6.0-alpha · CPU runtime
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
