import { randomUUID, timingSafeEqual } from "crypto";
import {
  STANDARD_AA_LIST,
  blosum62Score,
  computeBiophysics,
  computeIsoelectricPoint,
  computeMutationDeltas,
  netChargeAtPh,
  normalizeProteinSequence,
  validateSequenceSync,
} from "../biophysics-engine";
import { createHash } from "crypto";

export {
  STANDARD_AA_LIST,
  blosum62Score,
  computeBiophysics,
  computeIsoelectricPoint,
  computeMutationDeltas,
  netChargeAtPh,
  normalizeProteinSequence,
};

export type PointMutationInput = {
  position: number;
  wildtype: string;
  mutant: string;
};

export type CatalogModel = {
  model_id: string;
  id: string;
  name: string;
  family: string;
  task: string;
  provider: string;
  hf_repo_id: string;
  revision_hash: string;
  revision_pinned: boolean;
  parameter_count: string;
  license: string;
  supported_tasks: string[];
  runtime_status: string;
  hardware_requirements: string;
  status: string;
  description: string;
  calibration_note: string;
  license_review_required: boolean;
};

const DEFAULT_CALIBRATION_NOTE =
  "Likelihoods from 35M–650M models are generally better calibrated for zero-shot scoring than ultra-large (>3B) models.";

const BASE_REGISTRY: Omit<CatalogModel, "revision_pinned" | "runtime_status" | "calibration_note">[] = [
  {
    model_id: "esm2-t6-8m",
    id: "esm2-t6-8m",
    name: "ESM-2 (8M)",
    family: "protein-language-model",
    task: "protein_embedding",
    provider: "Meta AI",
    hf_repo_id: "facebook/esm2_t6_8M_UR50D",
    revision_hash: "unpinned",
    parameter_count: "8M (~32 MB)",
    license: "MIT",
    supported_tasks: ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
    hardware_requirements: "CPU (2 GB RAM) or GPU",
    status: "catalog_only",
    description: "Lightweight ESM-2 protein language model for fast CPU/GPU embeddings, heatmaps, and zero-shot scoring.",
    license_review_required: false,
  },
  {
    model_id: "esm2_t33_650M_UR50D",
    id: "esm2_t33_650M_UR50D",
    name: "ESM-2 (650M)",
    family: "protein-language-model",
    task: "protein_embedding",
    provider: "Meta AI",
    hf_repo_id: "facebook/esm2_t33_650M_UR50D",
    revision_hash: "unpinned",
    parameter_count: "650M (~2.5 GB)",
    license: "MIT",
    supported_tasks: ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
    hardware_requirements: "GPU recommended (8+ GB VRAM)",
    status: "catalog_only",
    description: "Mid-sized protein language model widely used for embeddings, masked logits, and zero-shot variant effect scoring.",
    license_review_required: false,
  },
  {
    model_id: "esmc-300m",
    id: "esmc-300m",
    name: "ESMC (300M)",
    family: "protein-language-model",
    task: "protein_embedding",
    provider: "EvolutionaryScale",
    hf_repo_id: "EvolutionaryScale/esmc-300m-2024-12",
    revision_hash: "unpinned",
    parameter_count: "300M",
    license: "Cambrian Open License",
    supported_tasks: ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
    hardware_requirements: "CPU or GPU (4+ GB VRAM)",
    status: "catalog_only",
    description: "Next-generation ESM Cambrian representation model; sharper and faster than ESM-2 at comparable scale.",
    license_review_required: true,
  },
  {
    model_id: "esmc-600m",
    id: "esmc-600m",
    name: "ESMC (600M)",
    family: "protein-language-model",
    task: "protein_embedding",
    provider: "EvolutionaryScale",
    hf_repo_id: "EvolutionaryScale/esmc-600m-2024-12",
    revision_hash: "unpinned",
    parameter_count: "600M",
    license: "Cambrian Open License",
    supported_tasks: ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
    hardware_requirements: "GPU recommended (8+ GB VRAM)",
    status: "catalog_only",
    description: "High-capacity ESM Cambrian protein language model for embeddings, heatmaps, and zero-shot scoring.",
    license_review_required: true,
  },
  {
    model_id: "vesm-35m",
    id: "vesm-35m",
    name: "VESM (35M Distilled)",
    family: "protein-language-model",
    task: "protein_embedding",
    provider: "Nature Methods (2026)",
    hf_repo_id: "vesm/VESM-35M",
    revision_hash: "unpinned",
    parameter_count: "35M",
    license: "MIT",
    supported_tasks: ["protein_embedding", "token_probabilities", "in_silico_mutagenesis"],
    hardware_requirements: "CPU (2 GB RAM)",
    status: "catalog_only",
    description: "Co-distilled compact protein language model optimized for CPU-speed variant effect prediction without MSAs.",
    license_review_required: true,
  },
  {
    model_id: "esmfold2",
    id: "esmfold2",
    name: "ESMFold2 (Biohub 2026)",
    family: "structure-prediction",
    task: "structure_prediction",
    provider: "Biohub",
    hf_repo_id: "Biohub/esmfold2",
    revision_hash: "unpinned",
    parameter_count: "open-weights",
    license: "MIT",
    supported_tasks: ["structure_prediction"],
    hardware_requirements: "GPU (16–24 GB VRAM)",
    status: "catalog_only",
    description: "Next-generation open-source complex & protein structure predictor released under MIT license via the esm package.",
    license_review_required: true,
  },
  {
    model_id: "esmfold-v1",
    id: "esmfold-v1",
    name: "ESMFold",
    family: "structure-prediction",
    task: "structure_prediction",
    provider: "Meta AI",
    hf_repo_id: "facebook/esmfold_v1",
    revision_hash: "unpinned",
    parameter_count: "3B (~12 GB)",
    license: "MIT",
    supported_tasks: ["structure_prediction"],
    hardware_requirements: "GPU (16–24 GB VRAM)",
    status: "catalog_only",
    description: "Single-sequence protein structure prediction model; adapter not mounted in this release.",
    license_review_required: true,
  },
];

const CALIBRATION_NOTES: Record<string, string> = {
  "vesm-35m": "Compact distilled model designed to avoid the overconfidence trap observed in 15B-scale PLMs.",
  esmfold2: "Structure confidence is reported via pLDDT / PAE, not sequence log-likelihoods.",
};

export function listModels(): CatalogModel[] {
  return BASE_REGISTRY.map((entry) => ({
    ...entry,
    revision_pinned: /^[0-9a-f]{40}$/i.test(entry.revision_hash),
    runtime_status: "weights_not_mounted",
    calibration_note: CALIBRATION_NOTES[entry.model_id] ?? DEFAULT_CALIBRATION_NOTE,
  }));
}

export function validateProteinSequence(sequence: string) {
  const res = validateSequenceSync(sequence);
  const sha256 = createHash("sha256").update(res.normalized_sequence, "utf8").digest("hex");
  return {
    ...res,
    sha256,
  };
}

type MsaEntry = {
  sequence_sha256: string;
  database_bundle: string;
  format: "a3m" | "sto" | "fasta";
  depth: number;
  size_bytes: number;
  content: Buffer;
  filename: string;
  created_at: string;
};

type JobStore = {
  msa: Map<string, MsaEntry>;
  mutagenesis: Map<string, Record<string, unknown>>;
  embeddings: Map<string, Record<string, unknown>>;
  tokenProbabilities: Map<string, Record<string, unknown>>;
};

const globalStore = globalThis as unknown as { __helixStore?: JobStore };
export const store: JobStore = globalStore.__helixStore ?? {
  msa: new Map(),
  mutagenesis: new Map(),
  embeddings: new Map(),
  tokenProbabilities: new Map(),
};
globalStore.__helixStore = store;

export function msaCacheKey(sha256: string, bundle: string): string {
  return `${sha256.toLowerCase()}::${bundle.trim()}`;
}

export function isValidSha256(value: string): boolean {
  return /^[0-9a-f]{64}$/i.test(value.trim());
}

export function detectMsaFormat(filename: string): "a3m" | "sto" | "fasta" {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".sto") || lower.endsWith(".stockholm")) return "sto";
  if (lower.endsWith(".fa") || lower.endsWith(".fasta")) return "fasta";
  return "a3m";
}

export function estimateMsaDepth(content: string, format: "a3m" | "sto" | "fasta"): number {
  const lines = content.split(/\r?\n/);
  if (format === "sto") {
    const ids = new Set(
      lines
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#") && !l.startsWith("//"))
        .map((l) => l.split(/\s+/)[0]),
    );
    return ids.size;
  }
  return lines.filter((l) => l.trim().startsWith(">")).length;
}

export function verifyUploadApiKey(provided: string | null): boolean {
  const configured = process.env.HELIX_UPLOAD_API_KEY;
  if (!configured) return process.env.NODE_ENV !== "production";
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function newJobId(): string {
  return randomUUID();
}
