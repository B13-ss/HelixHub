import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { KYTE_DOOLITTLE, AminoAcid, AA_SET } from '../bio/constants';
import { ParsedStructure, ResidueNode, Vec3 } from '../bio/structure';

export type ColorScheme = 'ss' | 'chain' | 'hydropathy' | 'bfactor';

interface StructureViewer3DProps {
  structure: ParsedStructure;
  colorScheme: ColorScheme;
  showLabels: boolean;
  overlayCoords?: Vec3[] | null;
  selectedResidue: ResidueNode | null;
  onSelectResidue: (res: ResidueNode | null) => void;
}

const CHAIN_PALETTE = ['#D1FE17', '#F7F7F8', '#fbbf24', '#34d399', '#60a5fa', '#fb7185'];

function getResidueColor(res: ResidueNode, scheme: ColorScheme, structure: ParsedStructure): string {
  if (scheme === 'ss') {
    if (res.ss === 'helix') return '#D1FE17';
    if (res.ss === 'sheet') return '#E5E7EB';
    return '#71767E';
  }
  if (scheme === 'chain') {
    const idx = Math.max(0, structure.chains.findIndex((c) => c.chainId === res.chainId));
    return CHAIN_PALETTE[idx % CHAIN_PALETTE.length];
  }
  if (scheme === 'hydropathy') {
    const h = AA_SET.has(res.oneLetter) ? KYTE_DOOLITTLE[res.oneLetter as AminoAcid] : 0;
    if (h >= 2.0) return '#D1FE17';
    if (h >= 0) return '#f59e0b';
    if (h >= -2.0) return '#d4d8df';
    return '#60a5fa';
  }
  // B-factor / pLDDT scale
  const span = Math.max(1, structure.maxBFactor - structure.minBFactor);
  const t = (res.bFactor - structure.minBFactor) / span;
  if (t > 0.75) return '#D1FE17';
  if (t > 0.45) return '#e5e7eb';
  if (t > 0.25) return '#fbbf24';
  return '#f43f5e';
}

export function StructureViewer3D({
  structure,
  colorScheme,
  showLabels,
  overlayCoords,
  selectedResidue,
  onSelectResidue,
}: StructureViewer3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rot, setRot] = useState({ rx: -0.22, ry: 0.42 });
  const [zoom, setZoom] = useState(1.12);
  const dragRef = useRef<{ active: boolean; x: number; y: number; rx: number; ry: number } | null>(null);
  const projectedRef = useRef<Array<{ res: ResidueNode; x: number; y: number; r: number }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 420;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background obsidian studio gradient
    const bg = ctx.createRadialGradient(width * 0.5, height * 0.45, 20, width * 0.5, height * 0.5, width * 0.7);
    bg.addColorStop(0, '#14161A');
    bg.addColorStop(1, '#050505');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const com = structure.centerOfMass;
    let maxDist = 6;
    for (const r of structure.residues) {
      const d = Math.hypot(r.ca.x - com.x, r.ca.y - com.y, r.ca.z - com.z);
      if (d > maxDist) maxDist = d;
    }
    const scaleBase = (Math.min(width, height) * 0.36) / maxDist;
    const scale = scaleBase * zoom;
    const focal = 680;

    const cosY = Math.cos(rot.ry);
    const sinY = Math.sin(rot.ry);
    const cosX = Math.cos(rot.rx);
    const sinX = Math.sin(rot.rx);

    const project = (pt: Vec3) => {
      const dx = pt.x - com.x;
      const dy = pt.y - com.y;
      const dz = pt.z - com.z;
      const x1 = dx * cosY - dz * sinY;
      const z1 = dx * sinY + dz * cosY;
      const y2 = dy * cosX - z1 * sinX;
      const z2 = dy * sinX + z1 * cosX;
      const persp = focal / Math.max(120, focal + z2 * scale * 0.55);
      return {
        sx: width / 2 + x1 * scale * persp,
        sy: height / 2 - y2 * scale * persp,
        z: z2,
        persp,
      };
    };

    // Draw subtle coordinate axes triad in bottom-left
    const ox = 36;
    const oy = height - 34;
    const axisDefs: Array<[Vec3, string, string]> = [
      [{ x: 1, y: 0, z: 0 }, '#f87171', 'X'],
      [{ x: 0, y: 1, z: 0 }, '#34d399', 'Y'],
      [{ x: 0, y: 0, z: 1 }, '#38bdf8', 'Z'],
    ];
    for (const [v, col, lbl] of axisDefs) {
      const ax = v.x * cosY - v.z * sinY;
      const az = v.x * sinY + v.z * cosY;
      const ay = v.y * cosX - az * sinX;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + ax * 18, oy - ay * 18);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillText(lbl, ox + ax * 23 - 3, oy - ay * 23 + 3);
    }

    // Collect depth-sorted draw primitives (bonds + spheres)
    type DrawItem = { z: number; draw: () => void };
    const items: DrawItem[] = [];
    const projectedList: Array<{ res: ResidueNode; x: number; y: number; r: number }> = [];

    const projRes = structure.residues.map((res) => ({
      res,
      p: project(res.ca),
      color: getResidueColor(res, colorScheme, structure),
    }));

    // Backbone trace segments
    for (let i = 0; i < projRes.length - 1; i++) {
      const a = projRes[i];
      const b = projRes[i + 1];
      if (a.res.chainId !== b.res.chainId) continue;
      if (Math.abs(b.res.resSeq - a.res.resSeq) > 2) continue;
      const midZ = (a.p.z + b.p.z) / 2;
      const thickness = (a.res.ss === 'helix' ? 4.8 : a.res.ss === 'sheet' ? 5.2 : 2.8) * ((a.p.persp + b.p.persp) / 2) * Math.min(1.4, Math.max(0.7, zoom));
      items.push({
        z: midZ + 0.05,
        draw: () => {
          ctx.strokeStyle = a.color;
          ctx.lineWidth = thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.p.sx, a.p.sy);
          ctx.lineTo(b.p.sx, b.p.sy);
          ctx.stroke();
        },
      });
    }

    // Optional Kabsch-superposed overlay conformer trace
    if (overlayCoords && overlayCoords.length > 1) {
      const oProj = overlayCoords.map((pt) => project(pt));
      for (let i = 0; i < oProj.length - 1; i++) {
        const a = oProj[i];
        const b = oProj[i + 1];
        items.push({
          z: (a.z + b.z) / 2,
          draw: () => {
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
            ctx.lineWidth = 2.0;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
            ctx.setLineDash([]);
          },
        });
      }
    }

    // Disulfide bridges
    for (const ss of structure.disulfides) {
      const ra = projRes.find((x) => x.res.chainId === ss.chainA && x.res.resSeq === ss.resA);
      const rb = projRes.find((x) => x.res.chainId === ss.chainB && x.res.resSeq === ss.resB);
      if (ra && rb) {
        items.push({
          z: (ra.p.z + rb.p.z) / 2,
          draw: () => {
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(ra.p.sx, ra.p.sy);
            ctx.lineTo(rb.p.sx, rb.p.sy);
            ctx.stroke();
            ctx.setLineDash([]);
          },
        });
      }
    }

    // Cα spheres with subtle specular highlight
    for (const item of projRes) {
      const isSelected = selectedResidue?.index === item.res.index;
      const rPx = (isSelected ? 7.5 : item.res.ss === 'coil' ? 3.8 : 4.8) * item.p.persp * Math.min(1.3, Math.max(0.7, zoom));
      projectedList.push({ res: item.res, x: item.p.sx, y: item.p.sy, r: rPx + 4 });
      items.push({
        z: item.p.z,
        draw: () => {
          const grad = ctx.createRadialGradient(
            item.p.sx - rPx * 0.35,
            item.p.sy - rPx * 0.35,
            rPx * 0.1,
            item.p.sx,
            item.p.sy,
            rPx
          );
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.28, item.color);
          grad.addColorStop(1, '#0d0e10');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(item.p.sx, item.p.sy, rPx, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(item.p.sx, item.p.sy, rPx + 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }

          if (showLabels && (item.res.index === 0 || item.res.index === projRes.length - 1 || item.res.index % 5 === 0 || isSelected)) {
            ctx.fillStyle = isSelected ? '#ffffff' : 'rgba(226, 232, 240, 0.8)';
            ctx.font = '10px "IBM Plex Mono", monospace';
            ctx.fillText(`${item.res.oneLetter}${item.res.resSeq}`, item.p.sx + rPx + 4, item.p.sy + 3);
          }
        },
      });
    }

    // Sort far-to-near (larger z first)
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();
    projectedRef.current = projectedList;
  }, [structure, colorScheme, showLabels, overlayCoords, rot, zoom, selectedResidue]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, rx: rot.rx, ry: rot.ry };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current?.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setRot({
      ry: dragRef.current.ry + dx * 0.0085,
      rx: Math.max(-1.45, Math.min(1.45, dragRef.current.rx + dy * 0.0085)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const moved = Math.hypot(e.clientX - dragRef.current.x, e.clientY - dragRef.current.y);
    dragRef.current = null;
    if (moved < 4) {
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      let hit: ResidueNode | null = null;
      let minD = 18;
      for (const p of projectedRef.current) {
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < Math.max(p.r, 10) && d < minD) {
          minD = d;
          hit = p.res;
        }
      }
      onSelectResidue(hit);
    }
  };

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#1F2124] bg-[#050505]">
      <canvas
        ref={canvasRef}
        data-testid="structure-3d-canvas"
        className="w-full h-[380px] sm:h-[420px] block cursor-grab active:cursor-grabbing touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { dragRef.current = null; }}
        onWheel={(e) => {
          e.preventDefault();
          setZoom((z) => Math.max(0.45, Math.min(2.8, z - e.deltaY * 0.001)));
        }}
      />
      <div className="absolute top-3 left-3 text-[11px] font-mono text-neutral-400 bg-[#050505]/85 px-2.5 py-1 rounded border border-[#1F2124] pointer-events-none">
        Drag to rotate · Scroll to zoom · Click residue to inspect
      </div>
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setRot({ rx: -0.22, ry: 0.42 });
            setZoom(1.12);
          }}
          aria-label="Reset 3D camera"
          className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded bg-[#0D0E10]/90 border border-[#2C2F34] text-neutral-300 hover:border-[#D1FE17] hover:text-[#D1FE17] transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>
      {selectedResidue && (
        <div className="absolute bottom-3 right-3 bg-[#08090B]/92 border border-[#D1FE17]/50 rounded-md px-3 py-2 text-[11px] font-mono text-neutral-200 space-y-0.5">
          <div className="text-[#D1FE17] font-semibold">
            {selectedResidue.resName} {selectedResidue.resSeq} (Chain {selectedResidue.chainId})
          </div>
          <div>SS: {selectedResidue.ss} · B/pLDDT: {selectedResidue.bFactor.toFixed(1)}</div>
          <div>
            φ: {selectedResidue.phi !== null ? `${selectedResidue.phi.toFixed(1)}°` : '—'} · ψ:{' '}
            {selectedResidue.psi !== null ? `${selectedResidue.psi.toFixed(1)}°` : '—'}
          </div>
        </div>
      )}
    </div>
  );
}
