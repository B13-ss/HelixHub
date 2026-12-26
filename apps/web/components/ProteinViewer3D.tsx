"use client";

import { useEffect, useRef, useState } from "react";
import type { MutationScore, PointMutation } from "@/lib/api";

declare global {
  interface Window {
    $3Dmol?: {
      createViewer: (el: HTMLElement, config?: Record<string, unknown>) => ThreeDmolViewer;
    };
  }
}

type ThreeDmolViewer = {
  clear: () => void;
  addModel: (data: string, format: string) => void;
  setStyle: (sel: Record<string, unknown>, style: Record<string, unknown>) => void;
  addSurface: (type: string, style: Record<string, unknown>, sel?: Record<string, unknown>) => void;
  addLabel: (text: string, opts: Record<string, unknown>, sel: Record<string, unknown>) => void;
  removeAllLabels: () => void;
  removeAllSurfaces: () => void;
  zoomTo: (sel?: Record<string, unknown>) => void;
  render: () => void;
  resize: () => void;
};

type Representation = "cartoon" | "stick" | "surface";

const THREEDMOL_CDN = "https://3Dmol.org/build/3Dmol-min.js";

function plddtColorFunc(atom: { b?: number }): string {
  const b = atom.b ?? 0;
  if (b >= 90) return "#0053D6";
  if (b >= 70) return "#65CBF3";
  if (b >= 50) return "#FFDB13";
  return "#FF7D45";
}

function load3DmolScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.$3Dmol) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${THREEDMOL_CDN}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Failed to load 3Dmol.js")));
      return;
    }
    const script = document.createElement("script");
    script.src = THREEDMOL_CDN;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load 3Dmol.js from CDN."));
    document.head.appendChild(script);
  });
}

function deltaLogPColor(score: MutationScore | undefined): string {
  if (!score) return "#f43f5e";
  if (score.fitness_class === "deleterious") return "#ef4444";
  if (score.fitness_class === "beneficial") return "#10b981";
  return "#f59e0b";
}

export function ProteinViewer3D({
  pdbData,
  mutations,
  mutationScores,
  label,
}: {
  pdbData: string | null;
  mutations: PointMutation[];
  mutationScores?: MutationScore[] | null;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<ThreeDmolViewer | null>(null);
  const [representation, setRepresentation] = useState<Representation>("cartoon");
  const [colorMode, setColorMode] = useState<"plddt" | "delta_logp">("plddt");
  const [scriptError, setScriptError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdbData || !containerRef.current) return;
    let cancelled = false;

    load3DmolScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.$3Dmol) return;
        setScriptError(null);

        if (!viewerRef.current) {
          viewerRef.current = window.$3Dmol.createViewer(containerRef.current, {
            backgroundColor: "#091321",
          });
        }
        const viewer = viewerRef.current;
        viewer.clear();
        viewer.removeAllLabels();
        viewer.removeAllSurfaces();
        viewer.addModel(pdbData, "pdb");

        const colorSpec = colorMode === "plddt"
          ? { colorfunc: plddtColorFunc }
          : { colorscheme: "ssJmol" };

        if (representation === "cartoon") {
          viewer.setStyle({}, { cartoon: colorSpec });
        } else if (representation === "stick") {
          viewer.setStyle({}, { stick: { radius: 0.16, ...colorSpec } });
        } else {
          viewer.setStyle({}, { cartoon: { color: "#2d4663", opacity: 0.65 } });
          viewer.addSurface("VDW", { opacity: 0.82, ...colorSpec }, {});
        }

        // Highlight staged point mutation positions directly in 3D
        for (const mut of mutations) {
          const mutLabel = `${mut.wildtype}${mut.position}${mut.mutant}`;
          const mScore = mutationScores?.find((s) => s.label === mutLabel);
          const highlightColor = colorMode === "delta_logp" ? deltaLogPColor(mScore) : "#f43f5e";
          const sel = { resi: mut.position };
          viewer.setStyle(sel, {
            cartoon: { color: highlightColor },
            stick: { color: highlightColor, radius: 0.28 },
            sphere: { color: highlightColor, scale: 0.35 },
          });
          viewer.addLabel(
            mScore ? `${mutLabel} (ΔlogP ${mScore.delta_log_prob > 0 ? "+" : ""}${mScore.delta_log_prob})` : mutLabel,
            {
              font: "DM Mono",
              fontSize: 11,
              fontColor: "#ffffff",
              backgroundColor: "#9f1239",
              backgroundOpacity: 0.85,
              borderRadius: 4,
            },
            sel,
          );
        }

        viewer.zoomTo();
        viewer.render();
      })
      .catch((err) => {
        if (!cancelled) {
          setScriptError(err instanceof Error ? err.message : "3Dmol.js unavailable.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdbData, representation, colorMode, mutations, mutationScores]);

  return (
    <div>
      <div className="wb-row" style={{ marginBottom: 10, justifyContent: "space-between" }}>
        <div className="wb-row" style={{ marginTop: 0 }}>
          {(["cartoon", "stick", "surface"] as Representation[]).map((rep) => (
            <button
              key={rep}
              type="button"
              className={`btn ${representation === rep ? "primary" : ""}`}
              style={{ padding: "6px 11px", fontSize: 11 }}
              onClick={() => setRepresentation(rep)}
            >
              {rep}
            </button>
          ))}
          <button
            type="button"
            className={`btn ${colorMode === "plddt" ? "primary" : ""}`}
            style={{ padding: "6px 11px", fontSize: 11 }}
            onClick={() => setColorMode("plddt")}
          >
            Color: pLDDT
          </button>
          <button
            type="button"
            className={`btn ${colorMode === "delta_logp" ? "primary" : ""}`}
            style={{ padding: "6px 11px", fontSize: 11 }}
            onClick={() => setColorMode("delta_logp")}
          >
            Color: ΔlogP Risk
          </button>
        </div>
        {label && <span className="pill">{label}</span>}
      </div>

      {scriptError ? (
        <div className="result" style={{ color: "#fca5a5" }}>{scriptError}</div>
      ) : (
        <div
          ref={containerRef}
          style={{
            position: "relative",
            width: "100%",
            height: 360,
            borderRadius: 10,
            border: "1px solid #24364d",
            background: "#091321",
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
          }}
        >
          {!pdbData && (
            <span className="muted" style={{ fontFamily: "'DM Mono', monospace", fontSize: 12 }}>
              Load a real AlphaFold DB structure (e.g., P04637 / TP53) to launch WebGL 3Dmol.js.
            </span>
          )}
        </div>
      )}

      {pdbData && (
        <div className="muted" style={{ marginTop: 8, fontSize: 11 }}>
          pLDDT scale: &gt;90 Very High (#0053D6) · 70–90 Confident (#65CBF3) · 50–70 Low (#FFDB13) · &lt;50 Very Low (#FF7D45) · Staged mutations highlighted in red/amber.
        </div>
      )}
    </div>
  );
}
