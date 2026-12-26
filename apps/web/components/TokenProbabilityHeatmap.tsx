"use client";

import { useState } from "react";

type Props = {
  alphabet: string[];
  positions: number[] | null;
  matrix: number[][] | null;
  sequence: string;
  adapterConfigured: boolean;
};

function viridisColor(p: number): string {
  const clamped = Math.max(0, Math.min(1, p));
  if (clamped < 0.2) return "#271a4a";
  if (clamped < 0.4) return "#31688e";
  if (clamped < 0.6) return "#21918c";
  if (clamped < 0.8) return "#5ec962";
  return "#fde725";
}

export function TokenProbabilityHeatmap({
  alphabet,
  positions,
  matrix,
  sequence,
  adapterConfigured,
}: Props) {
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);

  if (!adapterConfigured || !matrix || !positions || positions.length === 0) {
    return (
      <div className="wb-slot" style={{ minHeight: 164 }}>
        <strong>20 × L Positional Token Probability Heatmap</strong>
        <p>
          Awaiting real ESM-2 masked-language-model probabilities. Enable{" "}
          <code>HELIX_ENABLE_LOCAL_ESM=true</code> on the backend with{" "}
          <code>torch</code> + <code>transformers</code> to populate this heatmap.
        </p>
        <span className="pill wb-badge-miss">adapter_configured=false · NO SYNTHETIC MATRIX</span>
      </div>
    );
  }

  return (
    <div style={{ background: "#091321", border: "1px solid #24364d", borderRadius: 10, padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <strong style={{ font: "500 13px 'DM Mono', monospace", color: "var(--cyan)" }}>
          Positional Token Probabilities (20 × {positions.length})
        </strong>
        <span className="muted" style={{ font: "11px 'DM Mono', monospace" }}>
          {hoverInfo ?? "Hover any cell to inspect P(aa | position)"}
        </span>
      </div>

      <div style={{ overflowX: "auto" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `28px repeat(${positions.length}, minmax(18px, 1fr))`,
            gap: 2,
            minWidth: Math.max(320, positions.length * 22 + 32),
          }}
        >
          <div />
          {positions.map((pos) => (
            <div
              key={`pos-${pos}`}
              style={{ font: "9px 'DM Mono', monospace", color: "var(--muted)", textAlign: "center" }}
            >
              {pos}
            </div>
          ))}
          {alphabet.map((aa, rowIdx) => (
            <div key={`row-${aa}`} style={{ display: "contents" }}>
              <div
                style={{
                  font: "600 10px 'DM Mono', monospace",
                  color: "var(--text)",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                {aa}
              </div>
              {positions.map((pos, colIdx) => {
                const prob = matrix[rowIdx]?.[colIdx] ?? 0;
                const isWt = sequence[pos - 1] === aa;
                return (
                  <div
                    key={`${aa}-${pos}`}
                    onMouseEnter={() =>
                      setHoverInfo(`${sequence[pos - 1] ?? "?"}${pos}${aa} · P=${prob.toFixed(4)}`)
                    }
                    onMouseLeave={() => setHoverInfo(null)}
                    style={{
                      height: 14,
                      background: viridisColor(prob),
                      borderRadius: 2,
                      border: isWt ? "1px solid #ffffff" : "1px solid transparent",
                      cursor: "crosshair",
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="muted" style={{ marginTop: 8, fontSize: 10, fontFamily: "'DM Mono', monospace" }}>
        Low (purple) → High (yellow) probability · White border marks wildtype residue.
      </div>
    </div>
  );
}
