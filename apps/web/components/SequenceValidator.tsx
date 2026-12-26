"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, AlertTriangle, X } from "lucide-react";
import {
  PROTEIN_PRESETS,
  computeBiophysics,
  computeShannonEntropy,
  sha256HexBrowser,
  validateSequenceSync,
} from "@/lib/biophysics-engine";
import { HydropathyProfileChart } from "@/components/HydropathyProfileChart";

export function SequenceValidator() {
  const [input, setInput] = useState(PROTEIN_PRESETS[1].fasta);
  const [sha256, setSha256] = useState<string>("");
  const [serverMsg, setServerMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const validation = useMemo(() => validateSequenceSync(input), [input]);
  const bio = useMemo(
    () => computeBiophysics(validation.normalized_sequence),
    [validation.normalized_sequence],
  );
  const entropy = useMemo(
    () => computeShannonEntropy(validation.normalized_sequence),
    [validation.normalized_sequence],
  );

  useEffect(() => {
    let active = true;
    if (!validation.normalized_sequence) {
      setSha256("");
      return;
    }
    sha256HexBrowser(validation.normalized_sequence).then((hash) => {
      if (active) setSha256(hash);
    });
    return () => {
      active = false;
    };
  }, [validation.normalized_sequence]);

  async function verifyOnServer() {
    setVerifying(true);
    setServerMsg(null);
    try {
      const resp = await fetch("/api/v1/sequences/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence: validation.normalized_sequence }),
      });
      const data = await resp.json();
      setSha256(data.sha256 ?? "");
      setServerMsg(`Verified via API · ${data.length} residues · ${data.sha256.slice(0, 16)}…`);
    } catch {
      setServerMsg("Could not reach validation endpoint.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="validator-grid">
      <div className="panel">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 12,
            flexWrap: "wrap",
          }}
        >
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 16 }}>
            Instant Sequence Pre-Flight
          </h3>
          <div className="row-inline" style={{ gap: 6 }}>
            {PROTEIN_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setInput(preset.fasta);
                  setServerMsg(null);
                }}
              >
                {preset.label.split(" ")[0]}
              </button>
            ))}
          </div>
        </div>

        <label className="field-label">
          FASTA or raw amino-acid sequence (computed live in browser)
          <textarea
            className="textarea"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setServerMsg(null);
            }}
            spellCheck={false}
          />
        </label>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginTop: 12,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12.5,
            }}
          >
            {validation.valid ? (
              validation.ambiguous_symbols.length > 0 ? (
                <span className="status-warn" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <AlertTriangle size={14} /> Valid (ambiguous symbols)
                </span>
              ) : (
                <span className="status-ok" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Check size={14} /> Valid alphabet
                </span>
              )
            ) : (
              <span className="status-err" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <X size={14} /> {validation.message}
              </span>
            )}
            <span aria-hidden="true" style={{ color: "var(--muted)" }}>·</span>
            <span className="mono-num" style={{ color: "var(--muted)" }}>
              {validation.length} aa
            </span>
          </div>

          <div className="row-inline" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={verifyOnServer}
              disabled={verifying || !validation.valid}
            >
              {verifying ? "Verifying…" : "Verify SHA-256"}
            </button>
            <Link href="/workspace" className="btn btn-primary btn-sm">
              Open in 3D <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        {(sha256 || serverMsg) && (
          <div className="msg-box" style={{ marginTop: 12, fontSize: 11 }}>
            <div>SHA-256: {sha256}</div>
            {serverMsg && <div className="status-ok" style={{ marginTop: 3 }}>{serverMsg}</div>}
          </div>
        )}
      </div>

      <div className="panel" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 18 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          <div className="ws-mini-stat">
            <span>Molecular Weight</span>
            <strong>{bio.molecular_weight_da.toFixed(1)} Da</strong>
          </div>
          <div className="ws-mini-stat">
            <span>Isoelectric Point</span>
            <strong>pH {bio.isoelectric_point.toFixed(2)}</strong>
          </div>
          <div className="ws-mini-stat">
            <span>Net Charge (pH 7)</span>
            <strong>{bio.net_charge_ph7 >= 0 ? "+" : ""}{bio.net_charge_ph7.toFixed(2)}</strong>
          </div>
          <div className="ws-mini-stat">
            <span>GRAVY Index</span>
            <strong>{bio.gravy >= 0 ? "+" : ""}{bio.gravy.toFixed(3)}</strong>
          </div>
          <div className="ws-mini-stat">
            <span>Aromaticity</span>
            <strong>{(bio.aromaticity * 100).toFixed(1)}%</strong>
          </div>
          <div className="ws-mini-stat">
            <span>Shannon Entropy</span>
            <strong>{entropy.toFixed(2)} bits</strong>
          </div>
        </div>

        <HydropathyProfileChart sequence={validation.normalized_sequence} height={152} />

        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 11.5,
              color: "var(--muted)",
              marginBottom: 6,
            }}
          >
            <span>Chou-Fasman Propensity Fractions</span>
            <span className="mono-num">
              Helix {(bio.helix_fraction * 100).toFixed(0)}% · Sheet {(bio.sheet_fraction * 100).toFixed(0)}% · Turn {(bio.turn_fraction * 100).toFixed(0)}%
            </span>
          </div>
          <div className="ss-bar">
            <div style={{ width: `${bio.helix_fraction * 100}%`, background: "#06b6d4" }} />
            <div style={{ width: `${bio.sheet_fraction * 100}%`, background: "#10b981" }} />
            <div style={{ width: `${bio.turn_fraction * 100}%`, background: "#64748b" }} />
          </div>
        </div>
      </div>
    </div>
  );
}
