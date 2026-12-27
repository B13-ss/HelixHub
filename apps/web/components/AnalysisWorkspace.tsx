"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileUp,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  type EmbeddingJobResult,
  type MsaCacheLookupResult,
  type MutagenesisJobResult,
  type PointMutation,
  type TokenProbabilityHeatmapResult,
  fetchAlphaFoldPdb,
  getTokenProbabilityJob,
  lookupMsaCache,
  queueEmbeddingJob,
  queueMutagenesisJob,
  queueTokenProbabilityJob,
  uploadMsaArtifact,
  validateSequence,
} from "@/lib/api";
import {
  PROTEIN_PRESETS,
  STANDARD_AA_LIST,
  computeBiophysics,
  computeComposition,
  computeMutationDeltas,
  computeShannonEntropy,
  sha256HexBrowser,
  validateSequenceSync,
  type ResidueNode,
} from "@/lib/biophysics-engine";
import { ProteinViewer3D } from "@/components/ProteinViewer3D";
import { HydropathyProfileChart } from "@/components/HydropathyProfileChart";
import { TokenProbabilityHeatmap } from "@/components/TokenProbabilityHeatmap";

const DEFAULT_BUNDLE = "uniref90_mgnify_pdb";
const DEFAULT_MODEL = "esm2_t33_650M_UR50D";

type SidebarTab = "sequence" | "mutations" | "jobs";
type TrayTab = "hydropathy" | "biophysics" | "deltas" | "provenance";

export function AnalysisWorkspace() {
  const defaultPreset = PROTEIN_PRESETS[1]; // Ubiquitin 76 aa — great compact 3D fold!

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("sequence");
  const [trayTab, setTrayTab] = useState<TrayTab>("hydropathy");

  const [rawInput, setRawInput] = useState(defaultPreset.fasta);
  const [sha256, setSha256] = useState("");
  const [bundle, setBundle] = useState(DEFAULT_BUNDLE);
  const [modelId, setModelId] = useState(DEFAULT_MODEL);

  const [msaCache, setMsaCache] = useState<MsaCacheLookupResult | null>(null);
  const [seqError, setSeqError] = useState<string | null>(null);
  const [checkingCache, setCheckingCache] = useState(false);
  const [uploadingMsa, setUploadingMsa] = useState(false);
  const [apiKey, setApiKey] = useState("");

  const [position, setPosition] = useState<number>(defaultPreset.suggestedMutations[0].position);
  const [mutant, setMutant] = useState<string>(defaultPreset.suggestedMutations[0].mutant);
  const [mutations, setMutations] = useState<PointMutation[]>(defaultPreset.suggestedMutations);
  const [mutError, setMutError] = useState<string | null>(null);
  const [mutJob, setMutJob] = useState<MutagenesisJobResult | null>(null);
  const [submittingMut, setSubmittingMut] = useState(false);

  const [embJob, setEmbJob] = useState<EmbeddingJobResult | null>(null);
  const [probJob, setProbJob] = useState<TokenProbabilityHeatmapResult | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [submittingEmb, setSubmittingEmb] = useState(false);
  const [submittingProb, setSubmittingProb] = useState(false);

  const [uniprotId, setUniprotId] = useState(defaultPreset.uniprotId);
  const [pdbData, setPdbData] = useState<string | null>(null);
  const [pdbLabel, setPdbLabel] = useState<string | undefined>(defaultPreset.label);
  const [pdbError, setPdbError] = useState<string | null>(null);
  const [loadingPdb, setLoadingPdb] = useState(false);

  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // ── Blazing-fast client-side deterministic engine (< 1 ms per edit) ──
  const validation = useMemo(() => validateSequenceSync(rawInput), [rawInput]);
  const normalized = validation.normalized_sequence;
  const biophysics = useMemo(() => computeBiophysics(normalized), [normalized]);
  const entropy = useMemo(() => computeShannonEntropy(normalized), [normalized]);
  const composition = useMemo(() => computeComposition(normalized), [normalized]);

  const liveDeltas = useMemo(() => {
    if (!validation.valid || mutations.length === 0) return [];
    const validMuts = mutations.filter(
      (m) => m.position >= 1 && m.position <= normalized.length && normalized[m.position - 1] === m.wildtype && m.wildtype !== m.mutant,
    );
    if (validMuts.length === 0) return [];
    try {
      return computeMutationDeltas(normalized, validMuts);
    } catch {
      return [];
    }
  }, [normalized, validation.valid, mutations]);

  useEffect(() => {
    let active = true;
    if (!normalized) {
      setSha256("");
      return;
    }
    sha256HexBrowser(normalized).then((h) => {
      if (active) setSha256(h);
    });
    return () => {
      active = false;
    };
  }, [normalized]);

  const currentWildtype = useMemo(() => {
    if (!normalized || position < 1 || position > normalized.length) return "";
    return normalized[position - 1];
  }, [normalized, position]);

  const mutantChoices = useMemo(
    () => STANDARD_AA_LIST.filter((aa) => aa !== currentWildtype),
    [currentWildtype],
  );

  const stagedPositions = useMemo(() => new Set(mutations.map((m) => m.position)), [mutations]);

  const maxCompFraction = useMemo(
    () => Math.max(0.05, ...composition.map((c) => c.fraction)),
    [composition],
  );

  function loadPreset(presetId: string) {
    const preset = PROTEIN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRawInput(preset.fasta);
    setUniprotId(preset.uniprotId);
    setPdbData(null);
    setPdbLabel(preset.label);
    setPdbError(null);
    setMutations(preset.suggestedMutations);
    setPosition(preset.suggestedMutations[0]?.position ?? 1);
    setMutant(preset.suggestedMutations[0]?.mutant ?? "A");
    setMsaCache(null);
    setMutJob(null);
    setEmbJob(null);
    setProbJob(null);
    setSeqError(null);
    setMutError(null);
  }

  function handleSelectPosition(nextPos: number) {
    const clamped = Math.max(1, Math.min(normalized.length || 1, nextPos));
    setPosition(clamped);
    setMutError(null);
    const nextWt = normalized[clamped - 1];
    if (nextWt && mutant === nextWt) {
      setMutant(STANDARD_AA_LIST.find((aa) => aa !== nextWt) ?? "A");
    }
  }

  function handle3DResidueSelect(pos: number, _res: ResidueNode) {
    handleSelectPosition(pos);
    setSidebarTab("mutations");
  }

  async function handleCheckMsaCache() {
    setSeqError(null);
    if (!validation.valid) {
      setSeqError("Enter a valid protein sequence first.");
      return;
    }
    setCheckingCache(true);
    try {
      const val = await validateSequence(normalized, undefined, apiKey);
      setSha256(val.sha256);
      const cache = await lookupMsaCache(val.sha256, bundle, apiKey);
      setMsaCache(cache);
    } catch (err) {
      setSeqError(err instanceof Error ? err.message : "Failed to reach HelixHub API.");
    } finally {
      setCheckingCache(false);
    }
  }

  async function handleUploadMsa(file: File | null) {
    if (!file || !validation.valid) return;
    setSeqError(null);
    setUploadingMsa(true);
    try {
      const digest = sha256 || (await validateSequence(normalized, undefined, apiKey)).sha256;
      const result = await uploadMsaArtifact(digest, file, bundle, apiKey);
      setMsaCache(result);
    } catch (err) {
      setSeqError(err instanceof Error ? err.message : "MSA upload failed.");
    } finally {
      setUploadingMsa(false);
    }
  }

  function handleAddMutation() {
    setMutError(null);
    if (!validation.valid || !normalized) {
      setMutError("Enter a valid protein sequence first.");
      return;
    }
    if (!currentWildtype || mutant === currentWildtype) {
      setMutError("Synonymous substitutions (WT = mutant) are blocked.");
      return;
    }
    const exists = mutations.some(
      (m) => m.position === position && m.wildtype === currentWildtype && m.mutant === mutant,
    );
    if (exists) {
      setMutError(`${currentWildtype}${position}${mutant} is already staged.`);
      return;
    }
    setMutations((prev) => [...prev, { position, wildtype: currentWildtype, mutant }]);
    setTrayTab("deltas");
  }

  async function handleRunMutagenesis() {
    setMutError(null);
    if (!validation.valid || mutations.length === 0) {
      setMutError("Stage at least one valid point mutation.");
      return;
    }
    setSubmittingMut(true);
    try {
      const queued = await queueMutagenesisJob({
        sequence: normalized,
        model_id: modelId,
        mutations,
        outputs: ["logits", "metrics", "embedding"],
      }, apiKey);
      setMutJob(queued);
      setTrayTab("deltas");
    } catch (err) {
      setMutError(err instanceof Error ? err.message : "Mutagenesis request failed.");
    } finally {
      setSubmittingMut(false);
    }
  }

  async function handleQueueEmbeddings() {
    setJobError(null);
    if (!validation.valid) {
      setJobError("Enter a valid protein sequence first.");
      return;
    }
    setSubmittingEmb(true);
    try {
      const queued = await queueEmbeddingJob({
        sequence: normalized,
        model_id: modelId,
        pooling: "mean",
        layers: [-1],
        include_projection: true,
      }, apiKey);
      setEmbJob(queued);
      setTrayTab("provenance");
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Embedding request failed.");
    } finally {
      setSubmittingEmb(false);
    }
  }

  async function handleQueueTokenProbabilities() {
    setJobError(null);
    if (!validation.valid) {
      setJobError("Enter a valid protein sequence first.");
      return;
    }
    setSubmittingProb(true);
    try {
      const queued = await queueTokenProbabilityJob(normalized, modelId, 1.0, apiKey);
      setProbJob(queued);
      setTrayTab("provenance");
      setTimeout(async () => {
        try {
          const refreshed = await getTokenProbabilityJob(queued.id, apiKey);
          setProbJob(refreshed);
        } catch {
          // keep current state
        }
      }, 450);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Heatmap request failed.");
    } finally {
      setSubmittingProb(false);
    }
  }

  async function handleLoadAlphaFold() {
    setPdbError(null);
    setLoadingPdb(true);
    try {
      const acc = uniprotId.trim().toUpperCase();
      const pdb = await fetchAlphaFoldPdb(acc, apiKey);
      setPdbData(pdb);
      setPdbLabel(`AF-${acc}-F1-v4`);
    } catch (err) {
      setPdbError(err instanceof Error ? err.message : "Could not load AlphaFold DB structure.");
    } finally {
      setLoadingPdb(false);
    }
  }

  async function handleLocalPdbFile(file: File | null) {
    if (!file) return;
    setPdbError(null);
    try {
      const text = await file.text();
      if (!text.includes("ATOM  ")) {
        setPdbError("Selected file does not contain PDB ATOM records.");
        return;
      }
      setPdbData(text);
      setPdbLabel(file.name.replace(/\.pdb$/i, ""));
    } catch {
      setPdbError("Could not read PDB file.");
    }
  }

  function handleExportCsv() {
    const header = [
      "label",
      "position",
      "wildtype",
      "mutant",
      "delta_mw_da",
      "delta_hydropathy",
      "delta_charge_ph7",
      "blosum62",
      "polarity_change",
      "volume_change",
      "note",
    ];
    const rows = liveDeltas.map((d) =>
      [
        d.label,
        d.position,
        d.wildtype,
        d.mutant,
        d.delta_mw_da,
        d.delta_hydropathy,
        d.delta_charge_ph7,
        d.blosum62_score,
        `"${d.polarity_change}"`,
        `"${d.volume_class_change}"`,
        `"${d.note}"`,
      ].join(","),
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `helixhub-mutations-${sha256.slice(0, 8) || "export"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportJson() {
    const payload = {
      sequence_sha256: sha256,
      length: normalized.length,
      model_id: modelId,
      biophysics,
      shannon_entropy_bits: entropy,
      mutations: liveDeltas,
      adapter_configured: Boolean(mutJob?.adapter_configured),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `helixhub-report-${sha256.slice(0, 8) || "export"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopySnippet() {
    const seq = normalized || "MKWVTFISLLFLFSSAYS";
    const mutJson = JSON.stringify(
      mutations.length ? mutations : [{ position: 2, wildtype: seq[1] ?? "K", mutant: "D" }],
    );
    const snippet = [
      "from helix import HelixClient",
      "",
      'with HelixClient("http://localhost:8000", api_key="YOUR_API_KEY") as client:',
      `    seq = "${seq}"`,
      `    job = client.submit_mutagenesis(seq, ${mutJson}, model_id="${modelId}")`,
      '    print(job["status"], job["adapter_configured"])',
    ].join("\n");
    navigator.clipboard?.writeText(snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  }

  return (
    <div>
      {/* Workspace Telemetry Ribbon */}
      <div className="ws-ribbon">
        <div className="ws-ribbon-left">
          <h1 className="ws-ribbon-title">Protein Analysis Console</h1>
          <div className="ws-ribbon-meta mono-num">
            <span className={validation.valid ? "status-ok" : "status-err"}>
              {validation.valid ? "● Valid alphabet" : "✖ Invalid"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{validation.length} aa</span>
            <span aria-hidden="true">·</span>
            <span>{biophysics.molecular_weight_da.toFixed(1)} Da</span>
            <span aria-hidden="true">·</span>
            <span>pI {biophysics.isoelectric_point.toFixed(2)}</span>
            {sha256 && (
              <>
                <span aria-hidden="true">·</span>
                <span>sha256 {sha256.slice(0, 10)}…</span>
              </>
            )}
          </div>
        </div>

        <div className="ws-preset-row">
          {PROTEIN_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => loadPreset(p.id)}
            >
              {p.label.split(" ")[0]}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleExportCsv}
            disabled={liveDeltas.length === 0}
            title="Export staged mutation deltas as CSV"
          >
            <Download size={12} /> CSV
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleExportJson}
            disabled={!validation.valid}
            title="Export full deterministic biophysics report as JSON"
          >
            <Download size={12} /> JSON
          </button>
        </div>
      </div>

      {/* Asymmetric Split Console: Left Control Column + Main 3D Stage */}
      <div className="ws-split">
        <aside className="ws-sidebar" aria-label="Analysis controls">
          <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--border)" }}>
            <label className="field-label" htmlFor="helixhub-api-key">Workspace API key</label>
            <input
              id="helixhub-api-key"
              className="input"
              type="password"
              autoComplete="off"
              placeholder="Required for hosted API access"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              style={{ width: "100%", marginTop: 5 }}
            />
            <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>
              Sent only with API requests; not saved by this page. Requires read, submit and upload scopes for all workspace tools.
            </div>
          </div>
          <div className="ws-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "sequence"}
              className={`ws-tab ${sidebarTab === "sequence" ? "active" : ""}`}
              onClick={() => setSidebarTab("sequence")}
            >
              Sequence
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "mutations"}
              className={`ws-tab ${sidebarTab === "mutations" ? "active" : ""}`}
              onClick={() => setSidebarTab("mutations")}
            >
              Mutations ({mutations.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarTab === "jobs"}
              className={`ws-tab ${sidebarTab === "jobs" ? "active" : ""}`}
              onClick={() => setSidebarTab("jobs")}
            >
              Models
            </button>
          </div>

          <div className="ws-sidebar-body">
            {sidebarTab === "sequence" && (
              <>
                <label className="field-label">
                  FASTA or raw amino-acid sequence
                  <textarea
                    className="textarea"
                    style={{ minHeight: 118 }}
                    value={rawInput}
                    onChange={(e) => {
                      setRawInput(e.target.value);
                      setMsaCache(null);
                    }}
                    spellCheck={false}
                  />
                </label>

                <div className="ws-mini-grid">
                  <div className="ws-mini-stat">
                    <span>Net Charge (pH 7)</span>
                    <strong>{biophysics.net_charge_ph7 >= 0 ? "+" : ""}{biophysics.net_charge_ph7.toFixed(2)}</strong>
                  </div>
                  <div className="ws-mini-stat">
                    <span>GRAVY</span>
                    <strong>{biophysics.gravy >= 0 ? "+" : ""}{biophysics.gravy.toFixed(3)}</strong>
                  </div>
                  <div className="ws-mini-stat">
                    <span>Aromaticity</span>
                    <strong>{(biophysics.aromaticity * 100).toFixed(1)}%</strong>
                  </div>
                  <div className="ws-mini-stat">
                    <span>Entropy</span>
                    <strong>{entropy.toFixed(2)} bits</strong>
                  </div>
                </div>

                <label className="field-label">
                  MSA cache database bundle
                  <input
                    className="input"
                    value={bundle}
                    onChange={(e) => setBundle(e.target.value)}
                  />
                </label>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleCheckMsaCache}
                  disabled={checkingCache || !validation.valid}
                >
                  {checkingCache ? "Checking Cache…" : "Check SHA-256 MSA Cache"}
                </button>

                {seqError && <div className="msg-box msg-err">{seqError}</div>}

                {msaCache && (
                  <div className="msg-box">
                    <div
                      className={msaCache.cache_hit ? "status-ok" : "status-warn"}
                      style={{ marginBottom: 4, fontWeight: 600 }}
                    >
                      {msaCache.cache_hit ? "● CACHE HIT" : "▲ CACHE MISS"} · {msaCache.database_bundle}
                    </div>
                    <div>{msaCache.message}</div>
                    {msaCache.presigned_url && (
                      <div style={{ marginTop: 6 }}>
                        <a
                          href={msaCache.presigned_url}
                          target="_blank"
                          rel="noreferrer"
                          className="status-cyan"
                        >
                          Download alignment ↗
                        </a>
                      </div>
                    )}
                    <div className="row-inline" style={{ marginTop: 10 }}>
                      <label className="btn btn-sm">
                        <FileUp size={12} /> {uploadingMsa ? "Uploading…" : "Upload .a3m"}
                        <input
                          type="file"
                          accept=".a3m,.sto,.stockholm,.fa,.fasta"
                          hidden
                          disabled={uploadingMsa}
                          onChange={(e) => handleUploadMsa(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </>
            )}

            {sidebarTab === "mutations" && (
              <>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Click any residue below or directly on the 3D molecule to inspect and stage point substitutions.
                </div>

                {normalized ? (
                  <div className="ws-seq-strip" aria-label="Interactive residue selector">
                    {normalized.split("").map((aa, idx) => {
                      const pos = idx + 1;
                      const isActive = position === pos;
                      const isStaged = stagedPositions.has(pos);
                      return (
                        <button
                          key={`${aa}-${pos}`}
                          type="button"
                          className={`ws-res ${isActive ? "active" : isStaged ? "staged" : ""}`}
                          onClick={() => handleSelectPosition(pos)}
                        >
                          {aa}
                          <small>{pos}</small>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="msg-box">Enter a sequence in the Sequence tab.</div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 0.7fr 0.8fr", gap: 8 }}>
                  <label className="field-label">
                    Position
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={normalized.length || 1}
                      value={position}
                      onChange={(e) => handleSelectPosition(Number(e.target.value) || 1)}
                    />
                  </label>
                  <label className="field-label">
                    WT
                    <input
                      className="input"
                      readOnly
                      value={currentWildtype || "—"}
                      style={{ textAlign: "center" }}
                    />
                  </label>
                  <label className="field-label">
                    Mutant
                    <select
                      className="select"
                      value={mutant}
                      onChange={(e) => setMutant(e.target.value)}
                    >
                      {mutantChoices.map((aa) => (
                        <option key={aa} value={aa}>
                          {aa}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button type="button" className="btn" onClick={handleAddMutation}>
                  <Plus size={14} /> Stage {currentWildtype || "?"}
                  {position}
                  {mutant}
                </button>

                {mutError && <div className="msg-box msg-err">{mutError}</div>}

                <div className="ws-mut-list">
                  {mutations.map((m, idx) => {
                    const delta = liveDeltas.find(
                      (d) => d.position === m.position && d.mutant === m.mutant,
                    );
                    return (
                      <div className="ws-mut-row" key={`${m.wildtype}${m.position}${m.mutant}-${idx}`}>
                        <div>
                          <strong style={{ color: "#fda4af" }}>
                            {m.wildtype}
                            {m.position}
                            {m.mutant}
                          </strong>
                          {delta && (
                            <span style={{ color: "var(--muted)", marginLeft: 8, fontSize: 11 }}>
                              B62 {delta.blosum62_score >= 0 ? "+" : ""}{delta.blosum62_score} · ΔMW {delta.delta_mw_da > 0 ? "+" : ""}{delta.delta_mw_da}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${m.wildtype}${m.position}${m.mutant}`}
                          onClick={() =>
                            setMutations((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                  {mutations.length === 0 && (
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>No mutations staged yet.</div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleRunMutagenesis}
                  disabled={submittingMut || mutations.length === 0}
                >
                  {submittingMut ? "Running…" : "Submit Mutagenesis Job"}
                </button>
              </>
            )}

            {sidebarTab === "jobs" && (
              <>
                <label className="field-label">
                  Target Protein Language Model
                  <select
                    className="select"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                  >
                    <option value="esm2-t6-8m">esm2-t6-8m · 8M (CPU/GPU)</option>
                    <option value="esm2_t33_650M_UR50D">esm2_t33_650M_UR50D · 650M</option>
                    <option value="esmc-300m">esmc-300m · EvolutionaryScale</option>
                    <option value="esmc-600m">esmc-600m · EvolutionaryScale</option>
                    <option value="vesm-35m">vesm-35m · Distilled CPU</option>
                  </select>
                </label>

                <div className="msg-box" style={{ fontSize: 11.5 }}>
                  <div className="status-warn" style={{ fontWeight: 600, marginBottom: 3 }}>
                    ▲ Weights not mounted (no fake inference)
                  </div>
                  Jobs return exact analytical biophysics and honestly report{" "}
                  <code>adapter_configured: false</code> until GPU workers are enabled.
                </div>

                <button
                  type="button"
                  className="btn"
                  onClick={handleQueueEmbeddings}
                  disabled={submittingEmb || !validation.valid}
                >
                  {submittingEmb ? "Queueing…" : "Queue Embeddings Job"}
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={handleQueueTokenProbabilities}
                  disabled={submittingProb || !validation.valid}
                >
                  {submittingProb ? "Queueing…" : "Queue 20 × L Heatmap Job"}
                </button>

                {jobError && <div className="msg-box msg-err">{jobError}</div>}

                <div className="msg-box" style={{ fontSize: 11 }}>
                  <div>Mutagenesis: {mutJob ? `${mutJob.status} (${mutJob.id.slice(0, 8)}…)` : "not run"}</div>
                  <div>Embeddings: {embJob ? `${embJob.status} (${embJob.id.slice(0, 8)}…)` : "not run"}</div>
                  <div>Heatmap: {probJob ? `${probJob.status} (${probJob.id.slice(0, 8)}…)` : "not run"}</div>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Main Unobstructed 3D Molecular Viewport Stage */}
        <div className="ws-viewport-card">
          <div className="ws-viewport-bar">
            <div className="row-inline" style={{ gap: 8 }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  color: "var(--muted)",
                }}
              >
                UniProt
                <input
                  className="input"
                  value={uniprotId}
                  onChange={(e) => setUniprotId(e.target.value)}
                  placeholder="P04637"
                  style={{ width: 96, padding: "5px 8px", fontSize: 12 }}
                />
              </label>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleLoadAlphaFold}
                disabled={loadingPdb}
              >
                {loadingPdb ? (
                  <>
                    <RefreshCw size={12} /> Loading…
                  </>
                ) : (
                  "Fetch AlphaFold v4"
                )}
              </button>
              <label className="btn btn-sm">
                <FileUp size={12} /> Load .pdb
                <input
                  type="file"
                  accept=".pdb,.ent"
                  hidden
                  onChange={(e) => handleLocalPdbFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
              Click any residue in 3D to select · Press <kbd className="mono-num">H</kbd> to toggle dock
            </div>
          </div>

          {pdbError && (
            <div
              className="msg-box msg-err"
              style={{ borderRadius: 0, borderLeft: 0, borderRight: 0, borderTop: 0 }}
            >
              {pdbError}
            </div>
          )}

          <ProteinViewer3D
            pdbData={pdbData}
            sequence={normalized}
            mutations={mutations}
            mutationScores={mutJob?.mutation_scores ?? null}
            selectedPosition={position}
            onSelectResidue={handle3DResidueSelect}
            label={pdbLabel}
            height={540}
            mode="workspace"
          />
        </div>
      </div>

      {/* Bottom Precision Telemetry Tray */}
      <section className="ws-tray" aria-label="Analytical telemetry tray">
        <div className="ws-tray-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={trayTab === "hydropathy"}
            className={`ws-tray-tab ${trayTab === "hydropathy" ? "active" : ""}`}
            onClick={() => setTrayTab("hydropathy")}
          >
            Hydropathy Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={trayTab === "biophysics"}
            className={`ws-tray-tab ${trayTab === "biophysics" ? "active" : ""}`}
            onClick={() => setTrayTab("biophysics")}
          >
            Biophysics &amp; Composition
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={trayTab === "deltas"}
            className={`ws-tray-tab ${trayTab === "deltas" ? "active" : ""}`}
            onClick={() => setTrayTab("deltas")}
          >
            Mutation Matrix ({liveDeltas.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={trayTab === "provenance"}
            className={`ws-tray-tab ${trayTab === "provenance" ? "active" : ""}`}
            onClick={() => setTrayTab("provenance")}
          >
            Token Heatmap &amp; Provenance
          </button>
        </div>

        <div className="ws-tray-body">
          {trayTab === "hydropathy" && (
            <HydropathyProfileChart
              sequence={normalized}
              mutations={mutations}
              selectedPosition={position}
              onSelectPosition={(pos) => {
                handleSelectPosition(pos);
                setSidebarTab("mutations");
              }}
              height={190}
            />
          )}

          {trayTab === "biophysics" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    color: "var(--muted)",
                    marginBottom: 8,
                  }}
                >
                  <span>Chou-Fasman Secondary Structure Propensities</span>
                  <span className="mono-num">
                    <span style={{ color: "#06b6d4" }}>α-Helix {(biophysics.helix_fraction * 100).toFixed(1)}%</span>
                    {" · "}
                    <span style={{ color: "#10b981" }}>β-Sheet {(biophysics.sheet_fraction * 100).toFixed(1)}%</span>
                    {" · "}
                    <span style={{ color: "#94a3b8" }}>Turn {(biophysics.turn_fraction * 100).toFixed(1)}%</span>
                  </span>
                </div>
                <div className="ss-bar" style={{ height: 12 }}>
                  <div style={{ width: `${biophysics.helix_fraction * 100}%`, background: "#06b6d4" }} />
                  <div style={{ width: `${biophysics.sheet_fraction * 100}%`, background: "#10b981" }} />
                  <div style={{ width: `${biophysics.turn_fraction * 100}%`, background: "#64748b" }} />
                </div>
              </div>

              <div className="comp-grid">
                {composition.map((item) => (
                  <div className="comp-cell" key={item.aa} title={`${item.aa}: ${item.count} residues (${(item.fraction * 100).toFixed(1)}%)`}>
                    <div className="comp-bar-track">
                      <div
                        className="comp-bar-fill"
                        style={{
                          height: `${(item.fraction / maxCompFraction) * 100}%`,
                          opacity: item.count > 0 ? 1 : 0.15,
                        }}
                      />
                    </div>
                    <span className="comp-aa">{item.aa}</span>
                    <span className="comp-pct">{(item.fraction * 100).toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trayTab === "deltas" && (
            liveDeltas.length > 0 ? (
              <div className="table-wrap">
                <table className="data-table mono-num">
                  <thead>
                    <tr>
                      <th>Mutation</th>
                      <th>BLOSUM62</th>
                      <th>ΔMW (Da)</th>
                      <th>ΔHydropathy</th>
                      <th>ΔCharge (pH 7)</th>
                      <th>Polarity Shift</th>
                      <th>Volume Shift</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveDeltas.map((d) => (
                      <tr key={d.label}>
                        <td style={{ color: "#fda4af", fontWeight: 600 }}>{d.label}</td>
                        <td className={d.blosum62_score < 0 ? "status-warn" : "status-ok"}>
                          {d.blosum62_score >= 0 ? `+${d.blosum62_score}` : d.blosum62_score}
                        </td>
                        <td>{d.delta_mw_da >= 0 ? `+${d.delta_mw_da.toFixed(2)}` : d.delta_mw_da.toFixed(2)}</td>
                        <td>{d.delta_hydropathy >= 0 ? `+${d.delta_hydropathy.toFixed(2)}` : d.delta_hydropathy.toFixed(2)}</td>
                        <td>{d.delta_charge_ph7 >= 0 ? `+${d.delta_charge_ph7.toFixed(2)}` : d.delta_charge_ph7.toFixed(2)}</td>
                        <td style={{ fontFamily: "var(--font-body)" }}>{d.polarity_change}</td>
                        <td style={{ fontFamily: "var(--font-body)" }}>{d.volume_class_change}</td>
                        <td style={{ fontFamily: "var(--font-body)", color: "var(--muted)" }}>{d.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="hc-empty">
                Stage a point mutation in the Mutations tab (or click any residue on the 3D molecule) to inspect exact physicochemical deltas.
              </div>
            )
          )}

          {trayTab === "provenance" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <TokenProbabilityHeatmap
                alphabet={probJob?.alphabet ?? STANDARD_AA_LIST}
                positions={probJob?.positions ?? null}
                matrix={probJob?.matrix ?? null}
                sequence={normalized}
                adapterConfigured={Boolean(probJob?.adapter_configured)}
              />

              <div className="msg-box">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ color: "var(--text)", fontFamily: "var(--font-body)", fontSize: 13 }}>
                    Reproducible helix-py Python Snippet
                  </strong>
                  <button type="button" className="btn btn-sm" onClick={handleCopySnippet}>
                    {copiedSnippet ? (
                      <>
                        <Check size={12} /> Copied
                      </>
                    ) : (
                      <>
                        <Copy size={12} /> Copy Snippet
                      </>
                    )}
                  </button>
                </div>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--text-secondary)", fontSize: 11.5 }}>
{`from helix import HelixClient

with HelixClient("http://localhost:8000", api_key="YOUR_API_KEY") as client:
    seq = "${normalized.slice(0, 64)}${normalized.length > 64 ? "…" : ""}"
    job = client.submit_mutagenesis(seq, ${JSON.stringify(mutations.slice(0, 3))}, model_id="${modelId}")
    print(job["status"], job["adapter_configured"])`}
                </pre>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
