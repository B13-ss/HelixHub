"use client";

import { useMemo, useState } from "react";
import { computeHydropathyProfile, type HydropathyPoint } from "@/lib/biophysics-engine";
import type { PointMutation } from "@/lib/api";

export function HydropathyProfileChart({
  sequence,
  mutations = [],
  selectedPosition = null,
  onSelectPosition,
  height = 170,
  windowSize = 5,
}: {
  sequence: string;
  mutations?: PointMutation[];
  selectedPosition?: number | null;
  onSelectPosition?: (pos: number) => void;
  height?: number;
  windowSize?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const profile = useMemo<HydropathyPoint[]>(
    () => computeHydropathyProfile(sequence, windowSize),
    [sequence, windowSize],
  );

  const svgWidth = 860;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = svgWidth - padL - padR;
  const plotH = height - padT - padB;
  const minY = -4.5;
  const maxY = 4.5;

  const xOf = (idx: number) => {
    if (profile.length <= 1) return padL + plotW / 2;
    return padL + (idx / (profile.length - 1)) * plotW;
  };
  const yOf = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    return padT + ((maxY - clamped) / (maxY - minY)) * plotH;
  };

  const linePath = useMemo(() => {
    if (!profile.length) return "";
    return profile
      .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(p.smoothed).toFixed(1)}`)
      .join(" ");
  }, [profile]);

  const areaPath = useMemo(() => {
    if (!profile.length) return "";
    const zeroY = yOf(0).toFixed(1);
    return `${linePath} L${xOf(profile.length - 1).toFixed(1)},${zeroY} L${xOf(0).toFixed(1)},${zeroY} Z`;
  }, [profile, linePath]);

  const mutPositions = useMemo(() => new Set(mutations.map((m) => m.position)), [mutations]);

  const activePoint = hoverIdx !== null ? profile[hoverIdx] : null;
  const zeroY = yOf(0);

  if (profile.length === 0) {
    return (
      <div className="hc-empty">
        Enter a protein sequence to plot its Kyte-Doolittle hydropathy profile.
      </div>
    );
  }

  return (
    <div className="hc-root">
      <div className="hc-header">
        <div className="hc-title">
          Kyte-Doolittle Hydropathy <span className="hc-sub">· window = {windowSize}</span>
        </div>
        <div className="hc-readout mono-num">
          {activePoint ? (
            <>
              <span>
                {activePoint.aa}
                {activePoint.position}
              </span>
              <span aria-hidden="true">·</span>
              <span>window {activePoint.smoothed >= 0 ? "+" : ""}{activePoint.smoothed.toFixed(2)}</span>
              <span aria-hidden="true">·</span>
              <span>residue {activePoint.raw >= 0 ? "+" : ""}{activePoint.raw.toFixed(1)}</span>
            </>
          ) : (
            <span>Hover curve to inspect residues · + hydrophobic / − hydrophilic</span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${height}`}
        className="hc-svg"
        preserveAspectRatio="none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * svgWidth;
          const clamped = Math.max(padL, Math.min(svgWidth - padR, relX));
          const ratio = (clamped - padL) / plotW;
          const idx = Math.round(ratio * (profile.length - 1));
          setHoverIdx(Math.max(0, Math.min(profile.length - 1, idx)));
        }}
        onClick={() => {
          if (hoverIdx !== null && onSelectPosition) {
            onSelectPosition(profile[hoverIdx].position);
          }
        }}
      >
        <defs>
          <linearGradient id="hydroFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#06B6D4" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[-4, -2, 0, 2, 4].map((tick) => {
          const y = yOf(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={svgWidth - padR}
                y1={y}
                y2={y}
                stroke={tick === 0 ? "rgba(148,163,184,0.34)" : "rgba(148,163,184,0.12)"}
                strokeDasharray={tick === 0 ? "4 4" : undefined}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="rgba(148,163,184,0.72)"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick > 0 ? `+${tick}` : tick}
              </text>
            </g>
          );
        })}

        {/* Area & Line */}
        <path d={areaPath} fill="url(#hydroFill)" />
        <path d={linePath} fill="none" stroke="#06B6D4" strokeWidth="1.9" strokeLinejoin="round" />

        {/* Selected position line */}
        {selectedPosition !== null &&
          selectedPosition >= 1 &&
          selectedPosition <= profile.length && (
            <line
              x1={xOf(selectedPosition - 1)}
              x2={xOf(selectedPosition - 1)}
              y1={padT}
              y2={height - padB}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
          )}

        {/* Staged mutation markers */}
        {profile.map((p, i) => {
          if (!mutPositions.has(p.position)) return null;
          const x = xOf(i);
          const y = yOf(p.smoothed);
          return (
            <g key={`mut-${p.position}`}>
              <line
                x1={x}
                x2={x}
                y1={padT}
                y2={height - padB}
                stroke="rgba(244,63,94,0.48)"
                strokeWidth="1"
              />
              <circle cx={x} cy={y} r="4.2" fill="#F43F5E" stroke="#06090F" strokeWidth="1.5" />
            </g>
          );
        })}

        {/* Active hover crosshair */}
        {hoverIdx !== null && activePoint && (
          <g>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={padT}
              y2={height - padB}
              stroke="rgba(6,182,212,0.72)"
              strokeWidth="1"
            />
            <line
              x1={padL}
              x2={svgWidth - padR}
              y1={yOf(activePoint.smoothed)}
              y2={yOf(activePoint.smoothed)}
              stroke="rgba(6,182,212,0.28)"
              strokeWidth="1"
            />
            <circle
              cx={xOf(hoverIdx)}
              cy={yOf(activePoint.smoothed)}
              r="4.5"
              fill="#06B6D4"
              stroke="#06090F"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* X axis endpoints */}
        <text
          x={padL}
          y={height - 8}
          fill="rgba(148,163,184,0.68)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          1
        </text>
        <text
          x={padL + plotW / 2}
          y={height - 8}
          textAnchor="middle"
          fill="rgba(148,163,184,0.68)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          Residue Position (zero line at {zeroY > 0 ? "0.0" : ""})
        </text>
        <text
          x={svgWidth - padR}
          y={height - 8}
          textAnchor="end"
          fill="rgba(148,163,184,0.68)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          {profile.length}
        </text>
      </svg>
    </div>
  );
}
