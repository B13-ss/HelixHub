"use client";
import { useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const EXAMPLE = ">sample_protein\nMKWVTFISLLFLFSSAYS";

export function SequenceValidator() {
  const [sequence, setSequence] = useState(EXAMPLE);
  const [result, setResult] = useState<string>("Paste a protein sequence in FASTA or raw sequence format, then validate it.");
  const [busy, setBusy] = useState(false);

  async function validate() {
    const raw = sequence.split("\n").filter(line => !line.startsWith(">")).join("\n");
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/sequences/validate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence: raw }),
      });
      const data = await response.json();
      setResult(JSON.stringify(data, null, 2));
    } catch {
      setResult("API unavailable. Start the FastAPI service at http://localhost:8000.");
    } finally { setBusy(false); }
  }

  return <div className="panel">
    <span className="eyebrow">Sequence workbench / 01</span>
    <h3 style={{ marginTop: 12 }}>Validate a protein sequence</h3>
    <p className="muted">FASTA header and whitespace are accepted. Validation checks the alphabet, not biological function.</p>
    <textarea aria-label="Protein sequence" value={sequence} onChange={event => setSequence(event.target.value)} />
    <button className="btn primary" onClick={validate} disabled={busy}>{busy ? "Validating…" : "Validate sequence →"}</button>
    <div className="result" style={{ marginTop: 14 }}>{result}</div>
  </div>;
}
