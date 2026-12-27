import React, { useState } from 'react';
import { ChargePoint, CompositionRow, SlidingPoint } from '../bio/protein';
import { MsaColumnMetric, PhyloNode } from '../bio/evolution';
import { ContactMapData, ResidueNode } from '../bio/structure';

export function HydropathyChart({ data, windowSize }: { data: SlidingPoint[]; windowSize: number }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (data.length === 0) return null;

  const width = 680;
  const height = 220;
  const pad = { top: 18, right: 20, bottom: 32, left: 46 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const minY = -4.5;
  const maxY = 4.5;
  const xScale = (i: number) => pad.left + (data.length <= 1 ? pw / 2 : (i / (data.length - 1)) * pw);
  const yScale = (v: number) => pad.top + ((maxY - Math.max(minY, Math.min(maxY, v))) / (maxY - minY)) * ph;

  const zeroY = yScale(0);
  const pathD = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(d.value).toFixed(1)}`).join(' ');
  const active = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
        <span>Kyte-Doolittle hydropathy (window = {windowSize} aa)</span>
        <span className="font-mono tabular-nums text-neutral-300">
          {active
            ? `Pos ${active.position} (${active.residue}) · ${active.value.toFixed(3)}`
            : 'Hover plot to inspect residue'}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Kyte-Doolittle hydropathy profile chart"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#08090B" rx="4" />
        {[-4, -2, 0, 2, 4].map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yScale(tick)}
              y2={yScale(tick)}
              stroke={tick === 0 ? '#34383F' : '#1B1D21'}
              strokeDasharray={tick === 0 ? '4 4' : undefined}
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={yScale(tick) + 4}
              textAnchor="end"
              className="fill-neutral-500 text-[10px] font-mono tabular-nums"
            >
              {tick > 0 ? `+${tick}` : tick}
            </text>
          </g>
        ))}
        {/* Hydrophobic threshold guide (+1.6) */}
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={yScale(1.6)}
          y2={yScale(1.6)}
          stroke="#f59e0b"
          strokeOpacity="0.4"
          strokeDasharray="3 3"
        />
        <text x={width - pad.right - 4} y={yScale(1.6) - 4} textAnchor="end" className="fill-amber-400/75 text-[9px] font-mono">
          +1.6 hydrophobic
        </text>
        <path d={pathD} fill="none" stroke="#D1FE17" strokeWidth="1.9" />
        {active && hoverIdx !== null && (
          <g>
            <line
              x1={xScale(hoverIdx)}
              x2={xScale(hoverIdx)}
              y1={pad.top}
              y2={height - pad.bottom}
              stroke="#D1FE17"
              strokeOpacity="0.45"
              strokeDasharray="3 3"
            />
            <circle cx={xScale(hoverIdx)} cy={yScale(active.value)} r="3.5" fill="#D1FE17" stroke="#050505" strokeWidth="1.5" />
          </g>
        )}
        {/* X-axis ticks */}
        {[0, Math.floor((data.length - 1) * 0.25), Math.floor((data.length - 1) * 0.5), Math.floor((data.length - 1) * 0.75), data.length - 1]
          .filter((v, i, arr) => arr.indexOf(v) === i && v >= 0)
          .map((idx) => (
            <text
              key={idx}
              x={xScale(idx)}
              y={height - 10}
              textAnchor="middle"
              className="fill-neutral-500 text-[10px] font-mono tabular-nums"
            >
              {data[idx].position}
            </text>
          ))}
        <text x={pad.left + pw / 2} y={height - 1} textAnchor="middle" className="fill-neutral-500 text-[9px]">
          Residue position
        </text>
        {/* Hit overlay */}
        <rect
          x={pad.left}
          y={pad.top}
          width={pw}
          height={ph}
          fill="transparent"
          className="cursor-crosshair"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(frac * (data.length - 1)));
          }}
        />
        <line x1={pad.left} x2={pad.left} y1={pad.top} y2={zeroY} stroke="transparent" />
      </svg>
    </div>
  );
}

export function ChargeCurveChart({ curve, pI, currentPH }: { curve: ChargePoint[]; pI: number; currentPH: number }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (curve.length === 0) return null;

  const width = 520;
  const height = 220;
  const pad = { top: 18, right: 20, bottom: 32, left: 46 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const minC = Math.min(-2, ...curve.map((p) => p.charge));
  const maxC = Math.max(2, ...curve.map((p) => p.charge));
  const span = Math.max(1, maxC - minC);
  const yMin = minC - span * 0.08;
  const yMax = maxC + span * 0.08;

  const xScale = (pH: number) => pad.left + (pH / 14) * pw;
  const yScale = (c: number) => pad.top + ((yMax - c) / (yMax - yMin)) * ph;

  const pathD = curve.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.pH).toFixed(1)} ${yScale(p.charge).toFixed(1)}`).join(' ');
  const active = hoverIdx !== null ? curve[hoverIdx] : null;

  return (
    <div>
      <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
        <span>Net charge titration curve (pH 0–14)</span>
        <span className="font-mono tabular-nums text-neutral-300">
          {active ? `pH ${active.pH.toFixed(1)} · ${active.charge >= 0 ? '+' : ''}${active.charge.toFixed(2)}` : `pI = ${pI.toFixed(2)}`}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Protein net charge titration curve"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#08090B" rx="4" />
        {/* Zero charge axis */}
        <line x1={pad.left} x2={width - pad.right} y1={yScale(0)} y2={yScale(0)} stroke="#34383F" strokeDasharray="4 4" />
        {/* Selected pH guide */}
        <line x1={xScale(currentPH)} x2={xScale(currentPH)} y1={pad.top} y2={height - pad.bottom} stroke="#D1FE17" strokeOpacity="0.4" strokeDasharray="3 3" />
        <text x={xScale(currentPH) + 4} y={pad.top + 11} className="fill-[#D1FE17]/80 text-[9px] font-mono">
          pH {currentPH.toFixed(1)}
        </text>
        {/* pI marker */}
        <circle cx={xScale(pI)} cy={yScale(0)} r="4" fill="#f59e0b" stroke="#050505" strokeWidth="1.5" />
        <text x={xScale(pI)} y={yScale(0) - 9} textAnchor="middle" className="fill-amber-300 text-[9px] font-mono">
          pI {pI.toFixed(2)}
        </text>

        <path d={pathD} fill="none" stroke="#D1FE17" strokeWidth="1.9" />
        {active && (
          <circle cx={xScale(active.pH)} cy={yScale(active.charge)} r="3.5" fill="#F7F7F8" stroke="#050505" strokeWidth="1.5" />
        )}
        {[0, 2, 4, 6, 7, 8, 10, 12, 14].map((tick) => (
          <text key={tick} x={xScale(tick)} y={height - 10} textAnchor="middle" className="fill-neutral-500 text-[10px] font-mono tabular-nums">
            {tick}
          </text>
        ))}
        <text x={pad.left - 8} y={yScale(0) + 4} textAnchor="end" className="fill-neutral-400 text-[10px] font-mono tabular-nums">0</text>
        <text x={pad.left - 8} y={pad.top + 8} textAnchor="end" className="fill-neutral-500 text-[10px] font-mono tabular-nums">
          +{Math.round(yMax)}
        </text>
        <text x={pad.left - 8} y={height - pad.bottom} textAnchor="end" className="fill-neutral-500 text-[10px] font-mono tabular-nums">
          {Math.round(yMin)}
        </text>
        <rect
          x={pad.left}
          y={pad.top}
          width={pw}
          height={ph}
          fill="transparent"
          className="cursor-crosshair"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(frac * (curve.length - 1)));
          }}
        />
      </svg>
    </div>
  );
}

const CAT_COLORS: Record<string, string> = {
  hydrophobic: '#D1FE17',
  aromatic: '#a3a8b0',
  polar: '#34d399',
  positive: '#60a5fa',
  negative: '#f87171',
  special: '#fbbf24',
};

export function CompositionChart({ rows }: { rows: CompositionRow[] }) {
  const maxPct = Math.max(5, ...rows.map((r) => r.percent));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-400">
        {Object.entries(CAT_COLORS).map(([cat, col]) => (
          <span key={cat} className="inline-flex items-center gap-1.5 capitalize">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: col }} />
            {cat}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-10 sm:grid-cols-20 gap-1.5 items-end h-36 pt-4">
        {rows.map((row) => {
          const pctH = Math.max(2, (row.percent / maxPct) * 100);
          return (
            <div key={row.aa} className="flex flex-col items-center h-full justify-end group" title={`${row.full} (${row.aa}): ${row.count} (${row.percent.toFixed(1)}%)`}>
              <span className="text-[10px] font-mono tabular-nums text-neutral-500 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                {row.count}
              </span>
              <div
                className="w-full rounded-t-[2px] transition-opacity group-hover:opacity-100 opacity-85"
                style={{ height: `${pctH}%`, backgroundColor: CAT_COLORS[row.category] ?? '#64748b' }}
              />
              <span className="mt-1.5 text-[11px] font-mono font-medium text-neutral-300">{row.aa}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EntropyChart({ columns }: { columns: MsaColumnMetric[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 760;
  const height = 160;
  const pad = { top: 14, right: 16, bottom: 26, left: 42 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const barW = Math.max(1.5, pw / Math.max(1, columns.length));
  const active = hoverIdx !== null ? columns[hoverIdx] : null;

  return (
    <div>
      <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
        <span>Per-column conservation (1 − H / log₂20)</span>
        <span className="font-mono tabular-nums text-neutral-300">
          {active
            ? `Col ${active.position} · ${active.consensus} · H=${active.entropyBits.toFixed(2)} bits · Cons ${(active.conservation * 100).toFixed(1)}%`
            : 'Hover bar to inspect column'}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Multiple sequence alignment conservation profile"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#08090B" rx="4" />
        {[0, 0.5, 1].map((v) => {
          const y = pad.top + (1 - v) * ph;
          return (
            <g key={v}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#1B1D21" />
              <text x={pad.left - 6} y={y + 3.5} textAnchor="end" className="fill-neutral-500 text-[9px] font-mono tabular-nums">
                {Math.round(v * 100)}%
              </text>
            </g>
          );
        })}
        {columns.map((c, i) => {
          const h = c.conservation * ph;
          const x = pad.left + (i / columns.length) * pw;
          const col = c.entropyBits === 0 ? '#D1FE17' : c.conservation > 0.75 ? '#e5e7eb' : '#f59e0b';
          return (
            <rect
              key={c.position}
              x={x}
              y={pad.top + (ph - h)}
              width={Math.max(1, barW - 1.5)}
              height={Math.max(1, h)}
              fill={col}
              opacity={hoverIdx === i ? 1 : 0.85}
              onMouseEnter={() => setHoverIdx(i)}
            />
          );
        })}
        <text x={pad.left + pw / 2} y={height - 6} textAnchor="middle" className="fill-neutral-500 text-[9px]">
          Alignment column (1–{columns.length})
        </text>
      </svg>
    </div>
  );
}

export function IdentityHeatmap({ ids, matrix }: { ids: string[]; matrix: number[][] }) {
  const n = ids.length;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs font-mono tabular-nums border-collapse">
        <thead>
          <tr>
            <th className="text-left text-neutral-500 font-normal py-1.5 pr-3">Sequence</th>
            {ids.map((id) => (
              <th key={id} className="text-center text-neutral-400 font-medium px-2 py-1.5 whitespace-nowrap">
                {id.length > 12 ? `${id.slice(0, 12)}…` : id}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ids.map((id, i) => (
            <tr key={id} className="border-t border-[#1C1E22]">
              <td className="py-1.5 pr-3 text-neutral-300 whitespace-nowrap">{id}</td>
              {matrix[i].map((val, j) => {
                const alpha = Math.max(0.06, Math.min(0.45, ((val - 40) / 60) * 0.45));
                return (
                  <td
                    key={j}
                    className={`text-center px-2 py-2 border border-[#0D0E10] ${i === j ? 'text-[#050505] font-semibold' : 'text-neutral-100'}`}
                    style={{ backgroundColor: i === j ? 'rgba(209, 254, 23, 0.85)' : `rgba(209, 254, 23, ${alpha.toFixed(2)})` }}
                  >
                    {val.toFixed(1)}%
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PhylogeneticTreeSvg({ root }: { root: PhyloNode | null }) {
  if (!root) return null;

  // Assign leaf Y indices and cumulative branch depth
  const leaves: PhyloNode[] = [];
  let maxDepth = 0;

  const traverseDepth = (node: PhyloNode, depth: number) => {
    node.depth = depth;
    if (depth > maxDepth) maxDepth = depth;
    if (!node.children || node.children.length === 0) {
      leaves.push(node);
    } else {
      for (const c of node.children) traverseDepth(c, depth + Math.max(0.0005, c.branchLength));
    }
  };
  traverseDepth(root, 0);

  const rowH = 38;
  const height = Math.max(160, leaves.length * rowH + 40);
  const width = 620;
  const padLeft = 24;
  const padRight = 185;
  const treeW = width - padLeft - padRight;

  leaves.forEach((leaf, idx) => {
    leaf.y = 22 + idx * rowH;
  });

  const assignInternalY = (node: PhyloNode): number => {
    if (!node.children || node.children.length === 0) return node.y ?? 0;
    const ys = node.children.map(assignInternalY);
    node.y = (Math.min(...ys) + Math.max(...ys)) / 2;
    return node.y;
  };
  assignInternalY(root);

  const xOf = (d: number) => padLeft + (maxDepth > 0 ? (d / maxDepth) * treeW : 0);
  const edges: React.ReactNode[] = [];
  const labels: React.ReactNode[] = [];

  const draw = (node: PhyloNode) => {
    const nx = xOf(node.depth ?? 0);
    const ny = node.y ?? 0;
    if (node.children && node.children.length > 0) {
      const childYs = node.children.map((c) => c.y ?? 0);
      edges.push(
        <line key={`v-${node.id}`} x1={nx} x2={nx} y1={Math.min(...childYs)} y2={Math.max(...childYs)} stroke="#4B5058" strokeWidth="1.5" />
      );
      for (const c of node.children) {
        const cx = xOf(c.depth ?? 0);
        const cy = c.y ?? 0;
        edges.push(
          <line key={`h-${c.id}`} x1={nx} x2={cx} y1={cy} y2={cy} stroke="#D1FE17" strokeWidth="1.5" />
        );
        draw(c);
      }
    } else {
      labels.push(
        <g key={`lbl-${node.id}`}>
          <circle cx={nx} cy={ny} r="3" fill="#D1FE17" />
          <text x={nx + 10} y={ny + 4} className="fill-neutral-200 text-[12px] font-mono">
            {node.name}
          </text>
        </g>
      );
    }
  };
  draw(root);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="Phylogenetic tree">
      {edges}
      {labels}
      {/* Scale bar */}
      <g transform={`translate(${padLeft}, ${height - 14})`}>
        <line x1="0" x2={treeW * 0.25} y1="0" y2="0" stroke="#64748b" strokeWidth="1.5" />
        <text x={treeW * 0.25 + 8} y="3.5" className="fill-neutral-500 text-[10px] font-mono tabular-nums">
          {(maxDepth * 0.25).toFixed(4)} subst./site
        </text>
      </g>
    </svg>
  );
}

export function ContactMapChart({
  data,
  onSelectResidue,
}: {
  data: ContactMapData;
  onSelectResidue?: (res: ResidueNode) => void;
}) {
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null);
  const n = data.residues.length;
  if (n === 0) return null;

  const size = 340;
  const pad = 30;
  const plot = size - pad - 10;
  const cell = plot / n;

  // Subsample labels cleanly
  const step = Math.max(1, Math.ceil(n / 6));

  return (
    <div>
      <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
        <span>Cα–Cα distance matrix (cutoff ≤ {data.cutoff.toFixed(1)} Å)</span>
        <span className="font-mono tabular-nums text-neutral-300">
          {hover
            ? `${data.residues[hover.i].oneLetter}${data.residues[hover.i].resSeq} ↔ ${data.residues[hover.j].oneLetter}${data.residues[hover.j].resSeq}: ${data.distances[hover.i][hover.j].toFixed(2)} Å`
            : `${data.contactCount} non-local contacts`}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[360px] h-auto block select-none"
        role="img"
        aria-label="Residue C-alpha contact map"
        onMouseLeave={() => setHover(null)}
      >
        <rect x={pad} y={10} width={plot} height={plot} fill="#08090B" />
        {data.distances.map((row, i) =>
          row.map((d, j) => {
            if (d > data.cutoff && d > 18) return null;
            const color =
              d <= data.cutoff
                ? `rgba(209, 254, 23, ${(1 - d / (data.cutoff + 3)).toFixed(2)})`
                : `rgba(82, 87, 96, ${(Math.max(0.08, 0.35 * (1 - d / 22))).toFixed(2)})`;
            return (
              <rect
                key={`${i}-${j}`}
                x={pad + j * cell}
                y={10 + i * cell}
                width={cell + 0.3}
                height={cell + 0.3}
                fill={color}
                className="cursor-pointer"
                onMouseEnter={() => setHover({ i, j })}
                onClick={() => onSelectResidue?.(data.residues[i])}
              />
            );
          })
        )}
        {data.residues.map((r, i) =>
          i % step === 0 ? (
            <g key={r.index}>
              <text x={pad - 4} y={10 + i * cell + cell / 2 + 3} textAnchor="end" className="fill-neutral-500 text-[8.5px] font-mono">
                {r.resSeq}
              </text>
              <text x={pad + i * cell + cell / 2} y={plot + 22} textAnchor="middle" className="fill-neutral-500 text-[8.5px] font-mono">
                {r.resSeq}
              </text>
            </g>
          ) : null
        )}
      </svg>
    </div>
  );
}

export function RamachandranChart({ residues }: { residues: ResidueNode[] }) {
  const [hover, setHover] = useState<ResidueNode | null>(null);
  const pts = residues.filter((r) => r.phi !== null && r.psi !== null);
  const size = 320;
  const pad = 34;
  const plot = size - pad - 14;
  const xOf = (phi: number) => pad + ((phi + 180) / 360) * plot;
  const yOf = (psi: number) => 14 + ((180 - psi) / 360) * plot;

  return (
    <div>
      <div className="flex items-center justify-between text-xs text-neutral-400 mb-2">
        <span>Ramachandran (φ, ψ) backbone dihedrals</span>
        <span className="font-mono tabular-nums text-neutral-300">
          {hover
            ? `${hover.oneLetter}${hover.resSeq} · φ ${hover.phi!.toFixed(1)}° · ψ ${hover.psi!.toFixed(1)}°`
            : `${pts.length} plotted residues`}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[340px] h-auto block select-none"
        role="img"
        aria-label="Ramachandran backbone dihedral scatter plot"
        onMouseLeave={() => setHover(null)}
      >
        <rect x={pad} y={14} width={plot} height={plot} fill="#08090B" rx="3" />
        {/* Approximate favored α-helix and β-sheet regions */}
        <rect x={xOf(-100)} y={yOf(-15)} width={xOf(-35) - xOf(-100)} height={yOf(-70) - yOf(-15)} fill="rgba(209,254,23,0.12)" stroke="rgba(209,254,23,0.4)" rx="4" />
        <rect x={xOf(-170)} y={yOf(170)} width={xOf(-75) - xOf(-170)} height={yOf(90) - yOf(170)} fill="rgba(229,231,235,0.10)" stroke="rgba(229,231,235,0.32)" rx="4" />
        <line x1={xOf(0)} x2={xOf(0)} y1={14} y2={14 + plot} stroke="#1F2124" strokeDasharray="3 3" />
        <line x1={pad} x2={pad + plot} y1={yOf(0)} y2={yOf(0)} stroke="#1F2124" strokeDasharray="3 3" />
        <text x={xOf(-67)} y={yOf(-42)} textAnchor="middle" className="fill-[#D1FE17]/75 text-[9px] font-mono">α</text>
        <text x={xOf(-122)} y={yOf(130)} textAnchor="middle" className="fill-neutral-300/75 text-[9px] font-mono">β</text>

        {pts.map((r) => (
          <circle
            key={`${r.chainId}-${r.resSeq}`}
            cx={xOf(r.phi!)}
            cy={yOf(r.psi!)}
            r={hover === r ? 4.5 : 3}
            fill={r.ss === 'helix' ? '#D1FE17' : r.ss === 'sheet' ? '#e5e7eb' : '#f59e0b'}
            opacity="0.92"
            onMouseEnter={() => setHover(r)}
          />
        ))}
        {[-180, -90, 0, 90, 180].map((v) => (
          <g key={v}>
            <text x={xOf(v)} y={14 + plot + 13} textAnchor="middle" className="fill-neutral-500 text-[8.5px] font-mono">{v}</text>
            <text x={pad - 5} y={yOf(v) + 3} textAnchor="end" className="fill-neutral-500 text-[8.5px] font-mono">{v}</text>
          </g>
        ))}
        <text x={pad + plot / 2} y={size - 2} textAnchor="middle" className="fill-neutral-500 text-[9px]">φ (degrees)</text>
      </svg>
    </div>
  );
}
