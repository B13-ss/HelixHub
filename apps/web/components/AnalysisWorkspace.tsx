"use client";

import { useMemo, useState } from "react";
import {
  type EmbeddingJobResult,
  type MsaCacheLookupResult,
  type MutagenesisJobResult,
  type PointMutation,
  type SequenceValidationResult,
  fetchAlphaFoldPdb,
  getMutagenesisJob,
  lookupMsaCache,
  queueEmbeddingJob,
  type TokenProbabilityHeatmapResult,
  getTokenProbabilityJob,
  queueMutagenesisJob,
  queueTokenProbabilityJob,
  uploadMsaArtifact,
  validateSequence,
} from "@/lib/api";
import { ProteinViewer3D } from "@/components/ProteinViewer3D";
import { TokenProbabilityHeatmap } from "@/components/TokenProbabilityHeatmap";

const EXAMPLE_FASTA = ">sample_protein\nMKWVTFISLLFLFSSAYS";
const STANDARD_AA = "ACDEFGHIKLMNPQRSTVWY".split("");
const DEFAULT_BUNDLE = "uniref90_mgnify_pdb";
const DEFAULT_MODEL = "esm2_t33_650M_UR50D";

function stripFastaHeader(input: string): string {
  return input
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith(">"))
    .join("\n");
}

export function AnalysisWorkspace() {
  const [rawInput, setRawInput] = useState(EXAMPLE_FASTA);
  const [bundle, setBundle] = useState(DEFAULT_BUNDLE);
  const [modelId, setModelId] = useState(DEFAULT_MODEL);

  const [validation, setValidation] = useState<SequenceValidationResult | null>(null);
  const [msaCache, setMsaCache] = useState<MsaCacheLookupResult | null>(null);
  const [seqError, setSeqError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [uploadingMsa, setUploadingMsa] = useState(false);
  const [uploadApiKey, setUploadApiKey] = useState("");

  const [position, setPosition] = useState<number>(1);
  const [mutant, setMutant] = useState<string>("A");
  const [mutations, setMutations] = useState<PointMutation[]>([]);
  const [mutError, setMutError] = useState<string | null>(null);
  const [mutJob, setMutJob] = useState<MutagenesisJobResult | null>(null);
  const [submittingMut, setSubmittingMut] = useState(false);

  const [embJob, setEmbJob] = useState<EmbeddingJobResult | null>(null);
  const [embError, setEmbError] = useState<string | null>(null);
  const [submittingEmb, setSubmittingEmb] = useState(false);

  const [uniprotId, setUniprotId] = useState("P04637");
  const [pdbData, setPdbData] = useState<string | null>(null);
  const [pdbLabel, setPdbLabel] = useState<string | undefined>(undefined);
  const [pdbError, setPdbError] = useState<string | null>(null);
  const [loadingPdb, setLoadingPdb] = useState(false);
  const [probJob, setProbJob] = useState<TokenProbabilityHeatmapResult | null>(null);
  const [submittingProb, setSubmittingProb] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const normalized = validation?.normalized_sequence ?? "";
  const currentWildtype = useMemo(() => {
    if (!normalized || position < 1 || position > normalized.length) return "";
    return normalized[position - 1];
  }, [normalized, position]);

  const mutantChoices = useMemo(
    () => STANDARD_AA.filter((aa) => aa !== currentWildtype),
    [currentWildtype],
  );

  async function handleValidateAndCheckCache() {
    setSeqError(null);
    setValidating(true);
    try {
      const cleaned = stripFastaHeader(rawInput);
      const val = await validateSequence(cleaned);
      setValidation(val);
      setMutations([]);
      setMutJob(null);
      setEmbJob(null);
      setPosition(1);
      if (val.valid && val.normalized_sequence.length > 0) {
        const firstWt = val.normalized_sequence[0];
        if (mutant === firstWt) {
          setMutant(STANDARD_AA.find((aa) => aa !== firstWt) ?? "A");
        }
        const cache = await lookupMsaCache(val.sha256, bundle);
        setMsaCache(cache);
      } else {
        setMsaCache(null);
      }
    } catch (err) {
      setSeqError(err instanceof Error ? err.message : "Failed to reach HelixHub API.");
    } finally {
      setValidating(false);
    }
  }

  async function handleUploadMsa(file: File | null) {
    if (!file || !validation?.valid) return;
    setSeqError(null);
    setUploadingMsa(true);
    try {
      const result = await uploadMsaArtifact(validation.sha256, file, bundle, uploadApiKey);
      setMsaCache(result);
    } catch (err) {
      setSeqError(err instanceof Error ? err.message : "MSA upload failed.");
    } finally {
      setUploadingMsa(false);
    }
  }

  function handleSelectPosition(nextPos: number) {
    setPosition(nextPos);
    setMutError(null);
    const nextWt = normalized[nextPos - 1];
    if (nextWt && mutant === nextWt) {
      setMutant(STANDARD_AA.find((aa) => aa !== nextWt) ?? "A");
    }
  }

  function handleAddMutation() {
    setMutError(null);
    if (!validation?.valid || !normalized) {
      setMutError("Validate a protein sequence in Panel A first.");
      return;
    }
    if (position < 1 || position > normalized.length) {
      setMutError(`Position must be between 1 and ${normalized.length}.`);
      return;
    }
    if (!currentWildtype || mutant === currentWildtype) {
      setMutError("Synonymous mutation (wildtype === mutant) is blocked.");
      return;
    }
    const exists = mutations.some(
      (m) => m.position === position && m.wildtype === currentWildtype && m.mutant === mutant,
    );
    if (exists) {
      setMutError(`Mutation ${currentWildtype}${position}${mutant} is already staged.`);
      return;
    }
    setMutations((prev) => [...prev, { position, wildtype: currentWildtype, mutant }]);
  }

  async function handleQueueMutagenesis() {
    setMutError(null);
    if (!validation?.valid || !normalized) {
      setMutError("Validate a protein sequence before queueing mutagenesis.");
      return;
    }
    if (mutations.length === 0) {
      setMutError("Stage at least one point mutation.");
      return;
    }
    setSubmittingMut(true);
    try {
      const queued = await queueMutagenesisJob({
        sequence: normalized,
        model_id: modelId,
        mutations,
        outputs: ["logits", "metrics", "embedding"],
      });
      setMutJob(queued);
    } catch (err) {
      setMutError(err instanceof Error ? err.message : "Failed to queue mutagenesis job.");
    } finally {
      setSubmittingMut(false);
    }
  }

  async function handleRefreshMutagenesis() {
    if (!mutJob) return;
    setMutError(null);
    try {
      const refreshed = await getMutagenesisJob(mutJob.id);
      setMutJob(refreshed);
    } catch (err) {
      setMutError(err instanceof Error ? err.message : "Failed to refresh job status.");
    }
  }

  async function handleQueueEmbeddings() {
    setEmbError(null);
    if (!validation?.valid || !normalized) {
      setEmbError("Validate a protein sequence in Panel A first.");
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
      });
      setEmbJob(queued);
    } catch (err) {
      setEmbError(err instanceof Error ? err.message : "Failed to queue embedding job.");
    } finally {
      setSubmittingEmb(false);
    }
  }

  async function handleQueueTokenProbabilities() {
    setEmbError(null);
    if (!validation?.valid || !normalized) {
      setEmbError("Validate a protein sequence in Panel A first.");
      return;
    }
    setSubmittingProb(true);
    try {
      const queued = await queueTokenProbabilityJob(normalized, modelId, 1.0);
      setProbJob(queued);
      setTimeout(async () => {
        try {
          const updated = await getTokenProbabilityJob(queued.id);
          setProbJob(updated);
        } catch {
          // keep queued state if polling fails
        }
      }, 450);
    } catch (err) {
      setEmbError(err instanceof Error ? err.message : "Failed to queue token probabilities.");
    } finally {
      setSubmittingProb(false);
    }
  }

  function handleCopyReproSnippet() {
    const seq = normalized || "MKWVTFISLLFLFSSAYS";
    const mutJson = JSON.stringify(
      mutations.length ? mutations : [{ position: 2, wildtype: seq[1] ?? "K", mutant: "D" }],
    );
    const snippet = [
      "from helix import HelixClient",
      "",
      'with HelixClient("http://localhost:8000") as client:',
      `    seq = "${seq}"`,
      `    job = client.submit_mutagenesis(seq, ${mutJson}, model_id="${modelId}")`,
      '    print(job["status"], job["adapter_configured"], job.get("provenance"))',
    ].join("\n");
    navigator.clipboard?.writeText(snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  }

  async function handleLoadAlphaFoldStructure() {
    setPdbError(null);
    setLoadingPdb(true);
    try {
      const acc = uniprotId.trim().toUpperCase();
      const pdb = await fetchAlphaFoldPdb(acc);
      setPdbData(pdb);
      setPdbLabel(`AF-${acc}-F1-v4`);
    } catch (err) {
      setPdbError(err instanceof Error ? err.message : "Could not load AlphaFold PDB.");
    } finally {
      setLoadingPdb(false);
    }
  }

  return (
    <section>
      <div className="wb-banner">
        REAL DETERMINISTIC BIOPHYSICS + HONEST NEURAL STATUS · MW, pI, GRAVY, aromaticity &amp; mutation deltas are computed analytically. Neural logits report <strong>adapter_configured: false</strong> unless <code>HELIX_ENABLE_LOCAL_ESM=true</code>.
      </div>

      <div className="wb-grid">
        {/* Panel A: Sequence & SHA-256 MSA Cache Inspector */}
        <div className="panel">
          <span className="eyebrow">Panel A / Sequence &amp; MSA Cache</span>
          <h3 style={{ marginTop: 10 }}>Pre-flight validation &amp; SHA-256 cache</h3>
          <p className="muted">
            Normalize sequences, inspect SHA-256 cache status, and upload real <code>.a3m</code> / <code>.sto</code> alignments to S3/MinIO.
          </p>
          <textarea
            aria-label="Protein sequence FASTA input"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
          />
          <div className="wb-row">
            <label className="wb-label" style={{ flex: 1 }}>
              MSA database bundle
              <input
                className="wb-input"
                value={bundle}
                onChange={(e) => setBundle(e.target.value)}
              />
            </label>
            <button
              className="btn primary"
              style={{ marginTop: 18 }}
              onClick={handleValidateAndCheckCache}
              disabled={validating}
            >
              {validating ? "Checking…" : "Validate & Check Cache"}
            </button>
          </div>
          {seqError && <div className="result" style={{ marginTop: 12, color: "#fca5a5" }}>{seqError}</div>}
          {validation && (
            <div className="result" style={{ marginTop: 12 }}>
              <div>valid: {String(validation.valid)} | length: {validation.length} aa</div>
              <div>sha256: {validation.sha256}</div>
              <div>{validation.message}</div>
            </div>
          )}
          {msaCache && (
            <div className="result" style={{ marginTop: 10 }}>
              <div style={{ marginBottom: 6 }}>
                <span className={`pill ${msaCache.cache_hit ? "wb-badge-hit" : "wb-badge-miss"}`}>
                  {msaCache.cache_hit ? "CACHE HIT" : "CACHE MISS"}
                </span>{" "}
                bundle: {msaCache.database_bundle}
              </div>
              <div>{msaCache.message}</div>
              {msaCache.presigned_url && (
                <div style={{ marginTop: 6 }}>
                  <a href={msaCache.presigned_url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan)" }}>
                    Download cached alignment ↗
                  </a>
                </div>
              )}
              <div className="wb-row" style={{ marginTop: 10 }}>
                <input
                  className="wb-input"
                  type="password"
                  placeholder="Optional X-API-Key"
                  value={uploadApiKey}
                  onChange={(e) => setUploadApiKey(e.target.value)}
                  style={{ padding: "6px 9px", fontSize: 11, maxWidth: 180 }}
                />
                <label className="btn" style={{ padding: "6px 11px", fontSize: 11 }}>
                  {uploadingMsa ? "Uploading…" : "Upload .a3m / .sto / .fasta"}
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
        </div>

        {/* Panel B: In-Silico Point Mutation Stager */}
        <div className="panel">
          <span className="eyebrow">Panel B / In-Silico Mutagenesis</span>
          <h3 style={{ marginTop: 10 }}>Stage point mutations</h3>
          <p className="muted">
            Staged residues highlight live in the 3D viewer below. Synonymous changes (<code>wt === mt</code>) are blocked.
          </p>

          {normalized ? (
            <div className="wb-seq-strip" aria-label="Interactive sequence positions">
              {normalized.split("").map((aa, idx) => {
                const pos = idx + 1;
                return (
                  <button
                    key={`${aa}-${pos}`}
                    type="button"
                    className={`wb-res ${position === pos ? "active" : ""}`}
                    onClick={() => handleSelectPosition(pos)}
                  >
                    {aa}
                    <small>{pos}</small>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="result" style={{ marginTop: 12 }}>
              Validate a sequence in Panel A to unlock residue selection.
            </div>
          )}

          <div className="wb-row">
            <label className="wb-label">
              Position (1-idx)
              <input
                className="wb-input"
                type="number"
                min={1}
                max={normalized.length || 1}
                value={position}
                onChange={(e) => handleSelectPosition(Number(e.target.value) || 1)}
                style={{ width: 108 }}
              />
            </label>
            <label className="wb-label">
              Wildtype
              <input
                className="wb-input"
                readOnly
                value={currentWildtype || "—"}
                style={{ width: 72, textAlign: "center" }}
              />
            </label>
            <label className="wb-label">
              Mutant
              <select
                className="wb-select"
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
            <button
              className="btn"
              type="button"
              style={{ marginTop: 18 }}
              onClick={handleAddMutation}
            >
              + Stage
            </button>
          </div>

          <div className="wb-row">
            {mutations.map((m, i) => (
              <span className="wb-chip" key={`${m.wildtype}${m.position}${m.mutant}-${i}`}>
                {m.wildtype}
                {m.position}
                {m.mutant}
                <button
                  type="button"
                  aria-label={`Remove ${m.wildtype}${m.position}${m.mutant}`}
                  onClick={() => setMutations((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="wb-row">
            <label className="wb-label" style={{ flex: 1 }}>
              Model ID
              <input
                className="wb-input"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
              />
            </label>
            <button
              className="btn primary"
              type="button"
              style={{ marginTop: 18 }}
              onClick={handleQueueMutagenesis}
              disabled={submittingMut}
            >
              {submittingMut ? "Queueing…" : "Run Mutagenesis"}
            </button>
            {mutJob && (
              <button
                className="btn"
                type="button"
                style={{ marginTop: 18 }}
                onClick={handleRefreshMutagenesis}
              >
                Refresh
              </button>
            )}
          </div>

          {mutError && <div className="result" style={{ marginTop: 12, color: "#fca5a5" }}>{mutError}</div>}
          {mutJob?.biophysics && (
            <div className="result" style={{ marginTop: 12 }}>
              <div style={{ marginBottom: 6 }}>
                <span className={`pill ${mutJob.adapter_configured ? "wb-badge-hit" : "wb-badge-miss"}`}>
                  {mutJob.status.toUpperCase()} · adapter_configured={String(mutJob.adapter_configured)}
                </span>
              </div>
              <div>
                MW: {mutJob.biophysics.molecular_weight_da} Da | pI: {mutJob.biophysics.isoelectric_point} | GRAVY: {mutJob.biophysics.gravy} | Aromaticity: {mutJob.biophysics.aromaticity}
              </div>
              {mutJob.biophysics.mutation_deltas?.map((d) => {
                const score = mutJob.mutation_scores?.find((s) => s.label === d.label);
                return (
                  <div key={d.label} style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <span>
                      {d.label}: ΔMW {d.delta_mw_da} Da · ΔHydro {d.delta_hydropathy} · ΔCharge {d.delta_charge_ph7} ({d.note})
                    </span>
                    {score && (
                      <span
                        className={`pill ${score.fitness_class === "beneficial" ? "wb-badge-hit" : "wb-badge-miss"}`}
                        style={{
                          fontSize: 10,
                          color: score.fitness_class === "deleterious" ? "#fca5a5" : undefined,
                          borderColor: score.fitness_class === "deleterious" ? "#7f1d1d" : undefined,
                        }}
                      >
                        ΔlogP {score.delta_log_prob > 0 ? "+" : ""}{score.delta_log_prob} · {score.fitness_class.toUpperCase()}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel C: Live 3Dmol.js Structure Viewer + Embedding Telemetry */}
        <div className="panel wb-full">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div>
              <span className="eyebrow">Panel C / Live 3Dmol.js Structure Viewer &amp; Embeddings</span>
              <h3 style={{ marginTop: 10 }}>AlphaFold DB structure &amp; staged mutation inspector</h3>
            </div>
            <div className="wb-row" style={{ marginTop: 0 }}>
              <label className="wb-label">
                UniProt ID
                <input
                  className="wb-input"
                  value={uniprotId}
                  onChange={(e) => setUniprotId(e.target.value)}
                  placeholder="P04637"
                  style={{ width: 120 }}
                />
              </label>
              <button
                className="btn primary"
                type="button"
                style={{ marginTop: 18 }}
                onClick={handleLoadAlphaFoldStructure}
                disabled={loadingPdb}
              >
                {loadingPdb ? "Fetching…" : "Load Real Sample Structure"}
              </button>
              <button
                className="btn"
                type="button"
                style={{ marginTop: 18 }}
                onClick={handleQueueEmbeddings}
                disabled={submittingEmb}
              >
                {submittingEmb ? "Queueing…" : "Queue ESM-2 Embeddings"}
              </button>
            </div>
          </div>

          {pdbError && <div className="result" style={{ marginBottom: 12, color: "#fca5a5" }}>{pdbError}</div>}
          {embError && <div className="result" style={{ marginBottom: 12, color: "#fca5a5" }}>{embError}</div>}

          <ProteinViewer3D pdbData={pdbData} mutations={mutations} mutationScores={mutJob?.mutation_scores ?? null} label={pdbLabel} />

          <div style={{ marginTop: 14 }}>
            <TokenProbabilityHeatmap
              alphabet={probJob?.alphabet ?? STANDARD_AA}
              positions={probJob?.positions ?? null}
              matrix={probJob?.matrix ?? null}
              sequence={normalized}
              adapterConfigured={Boolean(probJob?.adapter_configured)}
            />
          </div>

          <div className="result" style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <strong style={{ color: "var(--cyan)" }}>Reproducibility &amp; Provenance Drawer</strong>
              <button
                className="btn"
                type="button"
                style={{ padding: "5px 10px", fontSize: 11 }}
                onClick={handleCopyReproSnippet}
              >
                {copiedSnippet ? "Copied!" : "Copy Reproducible Python Snippet"}
              </button>
            </div>
            <div>
              {(() => {
                const prov = mutJob?.provenance ?? probJob?.provenance ?? embJob?.provenance;
                if (!prov) {
                  return "No completed neural run yet. Provenance (model_revision, transformers_version, torch_version, device, seed=42, execution_ms) attaches automatically to every processed job.";
                }
                return `model=${prov.model_id} · rev=${prov.model_revision} · transformers=${prov.transformers_version} · torch=${prov.torch_version} · device=${prov.device} · seed=${prov.seed} · ${prov.execution_ms} ms`;
              })()}
            </div>
          </div>

          <div className="wb-slot-grid">
            <div className="wb-slot">
              <strong>2D Embedding Scatter (UMAP / t-SNE)</strong>
              <p>
                {embJob
                  ? `Job ${embJob.id.slice(0, 8)}… (${embJob.status}, ${embJob.pooling} pooling).`
                  : "Queue an embedding job to compute deterministic biophysics and reserve a neural vector slot."}
              </p>
              <span className={`pill ${embJob?.adapter_configured ? "wb-badge-hit" : "wb-badge-miss"}`}>
                {embJob ? `${embJob.status.toUpperCase()} · adapter=${String(embJob.adapter_configured)}` : "AWAITING WORKER"}
              </span>
            </div>
            <div className="wb-slot">
              <strong>Positional Token Probabilities</strong>
              <p>
                {probJob
                  ? `Job ${probJob.id.slice(0, 8)}… (${probJob.status}, 20 × ${probJob.length}).`
                  : "Queue a masked-LM job to compute real 20 × L probabilities when ESM-2 is enabled."}
              </p>
              <button
                className="btn"
                type="button"
                style={{ padding: "6px 10px", fontSize: 11, alignSelf: "flex-start" }}
                onClick={handleQueueTokenProbabilities}
                disabled={submittingProb}
              >
                {submittingProb ? "Queueing…" : "Queue Heatmap"}
              </button>
            </div>
            <div className="wb-slot">
              <strong>Deterministic Biophysics Telemetry</strong>
              <p>
                {embJob?.biophysics
                  ? `MW ${embJob.biophysics.molecular_weight_da} Da · pI ${embJob.biophysics.isoelectric_point} · GRAVY ${embJob.biophysics.gravy}`
                  : "Zero-GPU analytical descriptors calculated on every queued sequence job."}
              </p>
              <span className="pill wb-badge-hit">ZERO-GPU READY</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
