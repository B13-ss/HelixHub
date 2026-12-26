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
      <div
        className="msg-box"
        style={{
          padding: "16px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ color: "var(--text)", fontFamily: "var(--font-body)", fontSize: 13 }}>
            20 × L Positional Token Probability Matrix
          </strong>
          <span className="status-warn" style={{ fontSize: 11.5 }}>
            ▲ adapter_configured = false · No synthetic matrix generated
          </span>
        </div>
        <span style={{ color: "var(--muted)", fontSize: 12 }}>
          Enable <code>HELIX_ENABLE_LOCAL_ESM=true</code> with PyTorch + Transformers on a GPU backend to populate real masked-language-model probabilities.
        </span>
      </div>
    );
  }

  return (
    <div style={{ background: "#070c14", border: "1px solid var(--line)", borderRadius: 6, padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <strong style={{ fontSize: 12.5, color: "var(--cyan-bright)", fontFamily: "var(--font-mono)" }}>
          Positional Token Probabilities (20 × {positions.length})
        </strong>
        <span style={{ fontSize: 11.5, color: "var(--muted)", fontFamily: "var(--font-mono)" }}>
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
              style={{ font: "9px 'JetBrains Mono', monospace", color: "var(--muted)", textAlign: "center" }}
            >
              {pos}
            </div>
          ))}
          {alphabet.map((aa, rowIdx) => (
            <div key={`row-${aa}`} style={{ display: "contents" }}>
              <div
                style={{
                  font: "600 10px 'JetBrains Mono', monospace",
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

      <div style={{ marginTop: 8, fontSize: 10.5, color: "var(--muted)", fontFamily: "var(--font-mono)" }}>
        Low (purple) → High (yellow) probability · White border marks wildtype residue.
      </div>
    </div>
  );
}
