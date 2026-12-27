import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Copy,
  CornerDownLeft,
  Download,
  FlaskConical,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { REFERENCE_PROTEINS, ReferenceProtein } from '../bio/samples';
import { NAV_ITEMS, NavSectionId } from '../types';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (id: NavSectionId) => void;
  onSelectReference: (ref: ReferenceProtein) => void;
  onCopyDigest: () => void;
  onCopyFasta: () => void;
  onExportArchive: () => void;
  activeAccession: string;
}

interface PaletteItem {
  id: string;
  group: 'Quick Actions' | 'Reference Targets' | 'Navigation';
  label: string;
  meta: string;
  badge?: string;
  icon: 'nav' | 'ref' | 'copy' | 'export' | 'ai';
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onSelectReference,
  onCopyDigest,
  onCopyFasta,
  onExportArchive,
  activeAccession,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-vertical-ai',
        group: 'Quick Actions',
        label: 'Open Vertical AI Model Hub',
        meta: 'Browse 14 specialized domain models & recommender',
        icon: 'ai',
        action: () => onNavigate('vertical_ai'),
      },
      {
        id: 'act-copy-sha',
        group: 'Quick Actions',
        label: 'Copy active SHA-256 provenance digest',
        meta: activeAccession,
        icon: 'copy',
        action: onCopyDigest,
      },
      {
        id: 'act-copy-fasta',
        group: 'Quick Actions',
        label: 'Copy active FASTA sequence',
        meta: activeAccession,
        icon: 'copy',
        action: onCopyFasta,
      },
      {
        id: 'act-export-archive',
        group: 'Quick Actions',
        label: 'Export projects archive JSON',
        meta: 'All local projects & saved runs',
        icon: 'export',
        action: onExportArchive,
      },
    ];

    const refs: PaletteItem[] = REFERENCE_PROTEINS.map((r) => ({
      id: `ref-${r.id}`,
      group: 'Reference Targets',
      label: r.name,
      meta: `${r.accession} · ${r.organism}`,
      badge: activeAccession === r.accession ? 'Active' : undefined,
      icon: 'ref',
      action: () => onSelectReference(r),
    }));

    const navs: PaletteItem[] = NAV_ITEMS.map((item) => ({
      id: `nav-${item.id}`,
      group: 'Navigation',
      label: item.label,
      meta: item.group,
      badge: item.implemented ? undefined : 'Planned',
      icon: 'nav',
      action: () => onNavigate(item.id),
    }));

    return [...actions, ...refs, ...navs];
  }, [activeAccession, onCopyDigest, onCopyFasta, onExportArchive, onNavigate, onSelectReference]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const groups: Array<PaletteItem['group']> = ['Quick Actions', 'Reference Targets', 'Navigation'];
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      filtered[selectedIdx].action();
      onClose();
    }
  };

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative z-10 w-full max-w-[600px] rounded-xl bg-[#0D0E10] border border-[#2C2F34] shadow-2xl overflow-hidden"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 h-13 border-b border-[#1F2124]">
          <Search className="w-4 h-4 text-[#D1FE17] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace, switch protein target, or run action..."
            className="flex-1 bg-transparent text-sm text-[#F7F7F8] placeholder:text-neutral-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 text-neutral-500 hover:text-[#F7F7F8] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[400px] overflow-y-auto p-2 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500">
              No matching workspaces, targets, or actions for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groups.map((grp) => {
              const groupItems = filtered.filter((it) => it.group === grp);
              if (groupItems.length === 0) return null;
              return (
                <div key={grp}>
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-neutral-500">{grp}</div>
                  <div className="space-y-0.5">
                    {groupItems.map((item) => {
                      runningIndex += 1;
                      const idx = runningIndex;
                      const isActive = idx === selectedIdx;
                      const Icon =
                        item.icon === 'ref'
                          ? FlaskConical
                          : item.icon === 'copy'
                            ? Copy
                            : item.icon === 'export'
                              ? Download
                              : item.icon === 'ai'
                                ? Sparkles
                                : ArrowRight;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setSelectedIdx(idx)}
                          onClick={() => {
                            item.action();
                            onClose();
                          }}
                          className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors ${
                            isActive
                              ? 'bg-[#D1FE17] text-[#050505]'
                              : 'text-neutral-200 hover:bg-[#16181C]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive ? 'text-[#050505]' : 'text-neutral-500'
                              }`}
                            />
                            <span className="text-[13px] font-medium truncate">{item.label}</span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-[11px] font-mono">
                            {item.badge && (
                              <span
                                className={
                                  isActive
                                    ? 'text-[#050505]/75'
                                    : item.badge === 'Active'
                                      ? 'text-[#D1FE17]'
                                      : 'text-neutral-500'
                                }
                              >
                                {item.badge}
                              </span>
                            )}
                            <span
                              className={`hidden sm:inline truncate max-w-[180px] ${
                                isActive ? 'text-[#050505]/70' : 'text-neutral-500'
                              }`}
                            >
                              {item.meta}
                            </span>
                            {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-[#050505]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2 border-t border-[#1F2124] bg-[#08090B] text-[11px] font-mono text-neutral-500">
          <span>↑ ↓ navigate · ↵ select · esc close</span>
          <span>HelixHub Command</span>
        </div>
      </div>
    </div>
  );
}
