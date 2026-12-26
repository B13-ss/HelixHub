/**
 * Pure TypeScript, zero-dependency deterministic protein biophysics,
 * sequence validation, PDB parser, and sequence-derived 3D backbone builder.
 * Runs identically in the browser (<1 ms) and on the server.
 */

export const STANDARD_AA_LIST = "ACDEFGHIKLMNPQRSTVWY".split("");
export const STANDARD_AA = new Set(STANDARD_AA_LIST);
export const AMBIGUOUS_AA = new Set("BJOUXZ".split(""));
export const ALLOWED_AA = new Set([...STANDARD_AA, ...AMBIGUOUS_AA]);

const WATER_MASS = 18.01528;

export const AA_MASS: Record<string, number> = {
  A: 71.0788, R: 156.1875, N: 114.1038, D: 115.0886, C: 103.1388,
  E: 129.1155, Q: 128.1307, G: 57.0519, H: 137.1411, I: 113.1594,
  L: 113.1594, K: 128.1741, M: 131.1926, F: 147.1766, P: 97.1167,
  S: 87.0782, T: 101.1051, W: 186.2132, Y: 163.1760, V: 99.1326,
};

export const KYTE_DOOLITTLE: Record<string, number> = {
  I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8,
  G: -0.4, T: -0.7, S: -0.8, W: -0.9, Y: -1.3, P: -1.6,
  H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5,
};

const PKA_NTERM = 8.6;
const PKA_CTERM = 3.6;
const PKA_POS: Record<string, number> = { K: 10.8, R: 12.5, H: 6.5 };
const PKA_NEG: Record<string, number> = { D: 3.9, E: 4.1, C: 8.5, Y: 10.1 };

export const POLARITY: Record<string, "nonpolar" | "polar" | "acidic" | "basic"> = {
  A: "nonpolar", V: "nonpolar", I: "nonpolar", L: "nonpolar",
  M: "nonpolar", F: "nonpolar", W: "nonpolar", P: "nonpolar",
  G: "nonpolar", S: "polar", T: "polar", C: "polar",
  Y: "polar", N: "polar", Q: "polar",
  D: "acidic", E: "acidic", K: "basic", R: "basic", H: "basic",
};

export const VOLUME_CLASS: Record<string, "tiny" | "small" | "medium" | "large"> = {
  G: "tiny", A: "tiny", S: "tiny", C: "tiny",
  P: "small", T: "small", D: "small", N: "small", V: "small",
  E: "medium", Q: "medium", H: "medium", I: "medium", L: "medium", M: "medium",
  K: "large", R: "large", F: "large", Y: "large", W: "large",
};

export const AA_VDW_RADIUS: Record<string, number> = {
  G: 1.45, A: 1.65, S: 1.72, C: 1.8, P: 1.85, T: 1.88, D: 1.9, N: 1.92,
  V: 1.95, E: 2.05, Q: 2.08, H: 2.12, I: 2.14, L: 2.14, M: 2.16,
  K: 2.22, R: 2.28, F: 2.3, Y: 2.34, W: 2.48,
};

export const AA_NAMES: Record<string, string> = {
  A: "Alanine", R: "Arginine", N: "Asparagine", D: "Aspartate", C: "Cysteine",
  E: "Glutamate", Q: "Glutamine", G: "Glycine", H: "Histidine", I: "Isoleucine",
  L: "Leucine", K: "Lysine", M: "Methionine", F: "Phenylalanine", P: "Proline",
  S: "Serine", T: "Threonine", W: "Tryptophan", Y: "Tyrosine", V: "Valine",
};

const THREE_TO_ONE: Record<string, string> = {
  ALA: "A", ARG: "R", ASN: "N", ASP: "D", CYS: "C",
  GLU: "E", GLN: "Q", GLY: "G", HIS: "H", ILE: "I",
  LEU: "L", LYS: "K", MET: "M", PHE: "F", PRO: "P",
  SER: "S", THR: "T", TRP: "W", TYR: "Y", VAL: "V",
  MSE: "M", SEC: "U", PYL: "O",
};

export const HELIX_FAVORING = new Set("EALMQKRH".split(""));
export const SHEET_FAVORING = new Set("VIYCWFT".split(""));
export const TURN_FAVORING = new Set("NGPSD".split(""));
export const AROMATIC = new Set("FWY".split(""));

const B62_ORDER = "ARNDCQEGHILKMFPSTWYV";
const B62_ROWS = [
  [ 4,-1,-2,-2, 0,-1,-1, 0,-2,-1,-1,-1,-1,-2,-1, 1, 0,-3,-2, 0],
  [-1, 5, 0,-2,-3, 1, 0,-2, 0,-3,-2, 2,-1,-3,-2,-1,-1,-3,-2,-3],
  [-2, 0, 6, 1,-3, 0, 0, 0, 1,-3,-3, 0,-2,-3,-2, 1, 0,-4,-2,-3],
  [-2,-2, 1, 6,-3, 0, 2,-1,-1,-3,-4,-1,-3,-3,-1, 0,-1,-4,-3,-3],
  [ 0,-3,-3,-3, 9,-3,-4,-3,-3,-1,-1,-3,-1,-2,-3,-1,-1,-2,-2,-1],
  [-1, 1, 0, 0,-3, 5, 2,-2, 0,-3,-2, 1, 0,-3,-1, 0,-1,-2,-1,-2],
  [-1, 0, 0, 2,-4, 2, 5,-2, 0,-3,-3, 1,-2,-3,-1, 0,-1,-3,-2,-2],
  [ 0,-2, 0,-1,-3,-2,-2, 6,-2,-4,-4,-2,-3,-3,-2, 0,-2,-2,-3,-3],
  [-2, 0, 1,-1,-3, 0, 0,-2, 8,-3,-3,-1,-2,-1,-2,-1,-2,-2, 2,-3],
  [-1,-3,-3,-3,-1,-3,-3,-4,-3, 4, 2,-3, 1, 0,-3,-2,-1,-3,-1, 3],
  [-1,-2,-3,-4,-1,-2,-3,-4,-3, 2, 4,-2, 2, 0,-3,-2,-1,-2,-1, 1],
  [-1, 2, 0,-1,-3, 1, 1,-2,-1,-3,-2, 5,-1,-3,-1, 0,-1,-3,-2,-2],
  [-1,-1,-2,-3,-1, 0,-2,-3,-2, 1, 2,-1, 5, 0,-2,-1,-1,-1,-1, 1],
  [-2,-3,-3,-3,-2,-3,-3,-3,-1, 0, 0,-3, 0, 6,-4,-2,-2, 1, 3,-1],
  [-1,-2,-2,-1,-3,-1,-1,-2,-2,-3,-3,-1,-2,-4, 7,-1,-1,-4,-3,-2],
  [ 1,-1, 1, 0,-1, 0, 0, 0,-1,-2,-2, 0,-1,-2,-1, 4, 1,-3,-2,-2],
  [ 0,-1, 0,-1,-1,-1,-1,-2,-2,-1,-1,-1,-1,-2,-1, 1, 5,-2,-2, 0],
  [-3,-3,-4,-4,-2,-2,-3,-2,-2,-3,-2,-3,-1, 1,-4,-3,-2,11, 2,-3],
  [-2,-2,-2,-3,-2,-1,-2,-3, 2,-1,-1,-2,-1, 3,-3,-2,-2, 2, 7,-1],
  [ 0,-3,-3,-3,-1,-2,-2,-3,-3, 3, 1,-2, 1,-1,-2,-2, 0,-3,-1, 4],
];

export type ProteinPreset = {
  id: string;
  label: string;
  uniprotId: string;
  description: string;
  fasta: string;
  suggestedMutations: { position: number; wildtype: string; mutant: string }[];
};

export const PROTEIN_PRESETS: ProteinPreset[] = [
  {
    id: "albumin_sig",
    label: "HSA Signal Peptide",
    uniprotId: "P02768",
    description: "Human serum albumin leader (18 aa)",
    fasta: ">P02768_HSA_signal\nMKWVTFISLLFLFSSAYS",
    suggestedMutations: [{ position: 2, wildtype: "K", mutant: "D" }],
  },
  {
    id: "ubiquitin",
    label: "Ubiquitin (UBQ)",
    uniprotId: "P0CG48",
    description: "Canonical 76-aa regulatory fold",
    fasta: ">P0CG48_UBQ_HUMAN\nMQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG",
    suggestedMutations: [
      { position: 48, wildtype: "K", mutant: "R" },
      { position: 63, wildtype: "K", mutant: "E" },
    ],
  },
  {
    id: "insulin",
    label: "Proinsulin Core",
    uniprotId: "P01308",
    description: "Human insulin B-C-A precursor (86 aa)",
    fasta: ">P01308_INS_HUMAN\nFVNQHLCGSHLVEALYLVCGERGFFYTPKTRREAEDLQVGQVELGGGPGAGSLQPLALEGSLQKRGIVEQCCTSICSLYQLENYCN",
    suggestedMutations: [{ position: 24, wildtype: "F", mutant: "S" }],
  },
  {
    id: "tp53_dbd",
    label: "TP53 Motif (N-term)",
    uniprotId: "P04637",
    description: "Tumor suppressor p53 fragment (90 aa)",
    fasta: ">P04637_TP53_frag\nMEEPQSDPSVEPPLSQETFSDLWKLLPENNVLSPLPSQAMDDLMLSPDDIEQWFTEDPGPDEAPRMPEAAPPVAPAPAAPTPAAPAPAPS",
    suggestedMutations: [{ position: 23, wildtype: "W", mutant: "G" }],
  },
];

export type BiophysicsSummary = {
  length: number;
  standard_residue_count: number;
  molecular_weight_da: number;
  isoelectric_point: number;
  net_charge_ph7: number;
  gravy: number;
  aromaticity: number;
  helix_fraction: number;
  sheet_fraction: number;
  turn_fraction: number;
  source: string;
};

export type MutationDeltaItem = {
  position: number;
  wildtype: string;
  mutant: string;
  label: string;
  delta_mw_da: number;
  delta_hydropathy: number;
  delta_charge_ph7: number;
  polarity_change: string;
  volume_class_change: string;
  blosum62_score: number;
  note: string;
};

export type InstantSequenceValidation = {
  valid: boolean;
  length: number;
  normalized_sequence: string;
  invalid_symbols: string[];
  ambiguous_symbols: string[];
  message: string;
};

export function stripFastaHeader(input: string): string {
  return input
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith(">"))
    .join("");
}

export function normalizeProteinSequence(sequence: string): string {
  return sequence.replace(/\s+/g, "").toUpperCase();
}

export function validateSequenceSync(sequence: string): InstantSequenceValidation {
  const normalized = normalizeProteinSequence(stripFastaHeader(sequence));
  const chars = [...normalized];
  const invalid = [...new Set(chars.filter((ch) => !ALLOWED_AA.has(ch)))].sort();
  const ambiguous = [...new Set(chars.filter((ch) => AMBIGUOUS_AA.has(ch)))].sort();
  const valid = normalized.length > 0 && invalid.length === 0;

  let message: string;
  if (!normalized) {
    message = "Sequence cannot be empty.";
  } else if (invalid.length > 0) {
    message = `Unsupported symbol${invalid.length > 1 ? "s" : ""}: ${invalid.join(", ")}`;
  } else if (ambiguous.length > 0) {
    message = `Valid alphabet with ambiguous residue${ambiguous.length > 1 ? "s" : ""}: ${ambiguous.join(", ")}`;
  } else {
    message = "Sequence alphabet is valid. This does not assess biological quality.";
  }

  return {
    valid,
    length: normalized.length,
    normalized_sequence: normalized,
    invalid_symbols: invalid,
    ambiguous_symbols: ambiguous,
    message,
  };
}

export async function sha256HexBrowser(text: string): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) return "";
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function netChargeAtPh(sequence: string, ph: number): number {
  let charge = 1.0 / (1.0 + 10.0 ** (ph - PKA_NTERM));
  charge -= 1.0 / (1.0 + 10.0 ** (PKA_CTERM - ph));
  for (const aa of sequence) {
    if (aa in PKA_POS) {
      charge += 1.0 / (1.0 + 10.0 ** (ph - PKA_POS[aa]));
    } else if (aa in PKA_NEG) {
      charge -= 1.0 / (1.0 + 10.0 ** (PKA_NEG[aa] - ph));
    }
  }
  return charge;
}

export function computeIsoelectricPoint(sequence: string): number {
  let lo = 0.0;
  let hi = 14.0;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2.0;
    if (netChargeAtPh(sequence, mid) > 0) lo = mid;
    else hi = mid;
  }
  return round((lo + hi) / 2.0, 2);
}

export function blosum62Score(wt: string, mt: string): number {
  const i = B62_ORDER.indexOf(wt.toUpperCase());
  const j = B62_ORDER.indexOf(mt.toUpperCase());
  if (i === -1 || j === -1) return 0;
  return B62_ROWS[i][j];
}

export function computeBiophysics(sequence: string): BiophysicsSummary {
  const seq = normalizeProteinSequence(sequence);
  const std = [...seq].filter((aa) => aa in AA_MASS);
  const n = std.length;
  if (n === 0) {
    return {
      length: seq.length,
      standard_residue_count: 0,
      molecular_weight_da: 0.0,
      isoelectric_point: 7.0,
      net_charge_ph7: 0.0,
      gravy: 0.0,
      aromaticity: 0.0,
      helix_fraction: 0.0,
      sheet_fraction: 0.0,
      turn_fraction: 0.0,
      source: "deterministic_biophysics_v1",
    };
  }
  const stdStr = std.join("");
  const mw = std.reduce((acc, aa) => acc + AA_MASS[aa], 0) + WATER_MASS;
  const gravy = std.reduce((acc, aa) => acc + KYTE_DOOLITTLE[aa], 0) / n;
  const aromaticity = std.filter((aa) => AROMATIC.has(aa)).length / n;
  const helixFraction = std.filter((aa) => HELIX_FAVORING.has(aa)).length / n;
  const sheetFraction = std.filter((aa) => SHEET_FAVORING.has(aa)).length / n;
  const turnFraction = std.filter((aa) => TURN_FAVORING.has(aa)).length / n;

  return {
    length: seq.length,
    standard_residue_count: n,
    molecular_weight_da: round(mw, 2),
    isoelectric_point: computeIsoelectricPoint(stdStr),
    net_charge_ph7: round(netChargeAtPh(stdStr, 7.0), 2),
    gravy: round(gravy, 4),
    aromaticity: round(aromaticity, 4),
    helix_fraction: round(helixFraction, 4),
    sheet_fraction: round(sheetFraction, 4),
    turn_fraction: round(turnFraction, 4),
    source: "deterministic_biophysics_v1",
  };
}

export function computeShannonEntropy(sequence: string): number {
  const seq = normalizeProteinSequence(sequence);
  if (!seq.length) return 0;
  const counts = new Map<string, number>();
  for (const ch of seq) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let h = 0;
  for (const count of counts.values()) {
    const p = count / seq.length;
    h -= p * Math.log2(p);
  }
  return round(h, 3);
}

export function computeComposition(sequence: string): { aa: string; count: number; fraction: number }[] {
  const seq = normalizeProteinSequence(sequence);
  const counts: Record<string, number> = {};
  for (const aa of STANDARD_AA_LIST) counts[aa] = 0;
  let total = 0;
  for (const ch of seq) {
    if (ch in counts) {
      counts[ch] += 1;
      total += 1;
    }
  }
  return STANDARD_AA_LIST.map((aa) => ({
    aa,
    count: counts[aa],
    fraction: total > 0 ? round(counts[aa] / total, 4) : 0,
  }));
}

export type HydropathyPoint = {
  position: number;
  aa: string;
  raw: number;
  smoothed: number;
};

export function computeHydropathyProfile(sequence: string, windowSize = 5): HydropathyPoint[] {
  const seq = normalizeProteinSequence(sequence);
  const chars = [...seq];
  const half = Math.floor(windowSize / 2);
  return chars.map((aa, idx) => {
    const raw = KYTE_DOOLITTLE[aa] ?? 0;
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, idx - half); j <= Math.min(chars.length - 1, idx + half); j += 1) {
      if (chars[j] in KYTE_DOOLITTLE) {
        sum += KYTE_DOOLITTLE[chars[j]];
        count += 1;
      }
    }
    return {
      position: idx + 1,
      aa,
      raw,
      smoothed: count > 0 ? round(sum / count, 3) : 0,
    };
  });
}

export function computeMutationDeltas(
  sequence: string,
  mutations: { position: number; wildtype: string; mutant: string }[],
): MutationDeltaItem[] {
  const seq = normalizeProteinSequence(sequence);
  return mutations.map((mut) => {
    const pos = Math.trunc(Number(mut.position));
    const wt = String(mut.wildtype).toUpperCase();
    const mt = String(mut.mutant).toUpperCase();
    if (!Number.isInteger(pos) || pos < 1 || pos > seq.length) {
      throw new Error(`Mutation position ${pos} is out of bounds for sequence length ${seq.length}.`);
    }
    if (seq[pos - 1] !== wt) {
      throw new Error(`Wildtype mismatch at position ${pos}: expected ${seq[pos - 1]}, got ${wt}.`);
    }
    if (wt === mt) {
      throw new Error(`Synonymous mutation ${wt}${pos}${mt} is not allowed.`);
    }
    if (!(wt in AA_MASS) || !(mt in AA_MASS)) {
      throw new Error(`Unsupported residue in mutation ${wt}${pos}${mt}.`);
    }
    const dMw = round(AA_MASS[mt] - AA_MASS[wt], 2);
    const dHydro = round(KYTE_DOOLITTLE[mt] - KYTE_DOOLITTLE[wt], 2);
    const dCharge = round(netChargeAtPh(mt, 7.0) - netChargeAtPh(wt, 7.0), 2);
    const wtPol = POLARITY[wt];
    const mtPol = POLARITY[mt];
    const wtVol = VOLUME_CLASS[wt];
    const mtVol = VOLUME_CLASS[mt];
    const notes: string[] = [];
    if (wtPol !== mtPol) notes.push(`polarity shift (${wtPol} -> ${mtPol})`);
    if (wtVol !== mtVol) notes.push(`volume shift (${wtVol} -> ${mtVol})`);
    if (Math.abs(dHydro) >= 3.0) notes.push("large hydropathy change");
    if (mt === "P") notes.push("proline backbone rigidity");
    if (mt === "G") notes.push("glycine backbone flexibility");

    return {
      position: pos,
      wildtype: wt,
      mutant: mt,
      label: `${wt}${pos}${mt}`,
      delta_mw_da: dMw,
      delta_hydropathy: dHydro,
      delta_charge_ph7: dCharge,
      polarity_change: `${wtPol} -> ${mtPol}`,
      volume_class_change: `${wtVol} -> ${mtVol}`,
      blosum62_score: blosum62Score(wt, mt),
      note: notes.length ? notes.join("; ") : "conservative substitution",
    };
  });
}

// ---------------------------------------------------------------------------
// 3D Structure Representation (PDB Parser + Honest Sequence Preview Builder)
// ---------------------------------------------------------------------------

export type SecondaryStructure = "helix" | "sheet" | "coil";

export type ResidueNode = {
  index: number; // 0-based within parsed array
  resi: number; // 1-based residue number
  resn: string; // 1-letter amino acid
  chain: string;
  x: number;
  y: number;
  z: number;
  bfactor: number; // pLDDT (0-100) for AlphaFold or B-factor
  ss: SecondaryStructure;
};

export type ParsedStructure = {
  residues: ResidueNode[];
  chains: string[];
  source: "empirical_pdb" | "sequence_preview";
  isAlphaFold: boolean;
  label: string;
  sequence: string;
};

export function parsePdbBackbone(pdbText: string, label = "Uploaded PDB"): ParsedStructure {
  const lines = pdbText.split(/\r?\n/);
  const helixRanges: { chain: string; start: number; end: number }[] = [];
  const sheetRanges: { chain: string; start: number; end: number }[] = [];
  let isAlphaFold = label.toUpperCase().startsWith("AF-");

  for (const line of lines) {
    if (line.startsWith("TITLE") || line.startsWith("HEADER") || line.startsWith("REMARK")) {
      if (line.toUpperCase().includes("ALPHAFOLD")) isAlphaFold = true;
    } else if (line.startsWith("HELIX ")) {
      const chain = line.slice(19, 20).trim() || "A";
      const start = parseInt(line.slice(21, 25).trim(), 10);
      const end = parseInt(line.slice(33, 37).trim(), 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) helixRanges.push({ chain, start, end });
    } else if (line.startsWith("SHEET ")) {
      const chain = line.slice(21, 22).trim() || "A";
      const start = parseInt(line.slice(22, 26).trim(), 10);
      const end = parseInt(line.slice(33, 37).trim(), 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) sheetRanges.push({ chain, start, end });
    }
  }

  const seen = new Set<string>();
  const residues: ResidueNode[] = [];
  const chainSet = new Set<string>();

  for (const line of lines) {
    if (!line.startsWith("ATOM  ")) continue;
    const atomName = line.slice(12, 16).trim();
    if (atomName !== "CA") continue;
    const altLoc = line.slice(16, 17).trim();
    if (altLoc && altLoc !== "A") continue;

    const chain = line.slice(21, 22).trim() || "A";
    const resiStr = line.slice(22, 26).trim();
    const resi = parseInt(resiStr, 10);
    if (Number.isNaN(resi)) continue;
    const key = `${chain}:${resi}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const res3 = line.slice(17, 20).trim().toUpperCase();
    const resn = THREE_TO_ONE[res3] ?? "X";
    const x = parseFloat(line.slice(30, 38).trim());
    const y = parseFloat(line.slice(38, 46).trim());
    const z = parseFloat(line.slice(46, 54).trim());
    const bfactor = parseFloat(line.slice(60, 66).trim()) || 0;
    if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) continue;

    let ss: SecondaryStructure = "coil";
    if (helixRanges.some((r) => r.chain === chain && resi >= r.start && resi <= r.end)) {
      ss = "helix";
    } else if (sheetRanges.some((r) => r.chain === chain && resi >= r.start && resi <= r.end)) {
      ss = "sheet";
    }

    chainSet.add(chain);
    residues.push({
      index: residues.length,
      resi,
      resn,
      chain,
      x,
      y,
      z,
      bfactor,
      ss,
    });
  }

  // If PDB lacked HELIX/SHEET records (common in AlphaFold exports), infer from CA(i)-CA(i+3) geometry
  if (helixRanges.length === 0 && sheetRanges.length === 0 && residues.length >= 6) {
    for (let i = 0; i < residues.length - 3; i += 1) {
      const a = residues[i];
      const b = residues[i + 3];
      if (a.chain !== b.chain) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (dist >= 4.7 && dist <= 5.95) {
        residues[i].ss = "helix";
        residues[i + 1].ss = "helix";
        residues[i + 2].ss = "helix";
      } else if (dist >= 9.0 && dist <= 11.4) {
        if (residues[i].ss === "coil") residues[i].ss = "sheet";
        if (residues[i + 1].ss === "coil") residues[i + 1].ss = "sheet";
      }
    }
  }

  // Center coordinates around centroid
  if (residues.length > 0) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const r of residues) {
      cx += r.x;
      cy += r.y;
      cz += r.z;
    }
    cx /= residues.length;
    cy /= residues.length;
    cz /= residues.length;
    for (const r of residues) {
      r.x -= cx;
      r.y -= cy;
      r.z -= cz;
    }
  }

  return {
    residues,
    chains: [...chainSet],
    source: "empirical_pdb",
    isAlphaFold,
    label,
    sequence: residues.map((r) => r.resn).join(""),
  };
}

/**
 * Generates an honest, schematic 3D fold from a primary sequence using
 * Chou-Fasman propensity blocks (alpha-helix 100°/residue, beta-strand pleat,
 * and smooth turns). Clearly marked source="sequence_preview".
 */
export function buildSchematicFoldFromSequence(sequence: string, label = "Sequence Preview"): ParsedStructure {
  const seq = normalizeProteinSequence(stripFastaHeader(sequence)).slice(0, 280);
  const chars = [...seq];
  if (chars.length === 0) {
    return {
      residues: [],
      chains: ["A"],
      source: "sequence_preview",
      isAlphaFold: false,
      label,
      sequence: "",
    };
  }

  // Assign smoothed secondary-structure segments from local propensity window
  const ss: SecondaryStructure[] = chars.map((_, i) => {
    let hScore = 0;
    let sScore = 0;
    let tScore = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(chars.length - 1, i + 2); j += 1) {
      const aa = chars[j];
      if (HELIX_FAVORING.has(aa)) hScore += 1;
      if (SHEET_FAVORING.has(aa)) sScore += 1;
      if (TURN_FAVORING.has(aa)) tScore += 1;
    }
    if (hScore >= sScore && hScore >= tScore && hScore >= 2) return "helix";
    if (sScore > hScore && sScore >= tScore && sScore >= 2) return "sheet";
    return "coil";
  });

  // Build compact tertiary ribbon using unit frame + gentle globular folding drift
  const residues: ResidueNode[] = [];
  let px = 0;
  let py = 0;
  let pz = 0;
  let angleY = 0;
  let angleX = 0.18;

  for (let i = 0; i < chars.length; i += 1) {
    const mode = ss[i];
    const t = i / Math.max(1, chars.length - 1);
    let x = px;
    let y = py;
    let z = pz;

    if (mode === "helix") {
      const theta = i * (100 * Math.PI / 180); // exact 3.6 residues / turn
      const radius = 2.3;
      const forward = 1.5;
      px += Math.cos(angleY) * forward * Math.cos(angleX);
      py += Math.sin(angleX) * forward;
      pz += Math.sin(angleY) * forward * Math.cos(angleX);
      x = px + Math.cos(theta) * radius * -Math.sin(angleY);
      y = py + Math.sin(theta) * radius;
      z = pz + Math.cos(theta) * radius * Math.cos(angleY);
    } else if (mode === "sheet") {
      const step = 3.2;
      const pleat = (i % 2 === 0 ? 1 : -1) * 0.9;
      px += Math.cos(angleY) * step * 0.72;
      py += pleat * 0.45 + Math.sin(angleX) * 0.7;
      pz += Math.sin(angleY) * step * 0.72;
      x = px;
      y = py + pleat * 0.55;
      z = pz;
    } else {
      // Smooth turn to pack the fold into a compact tertiary silhouette
      angleY += 0.62 + (i % 3 === 0 ? 0.25 : 0);
      angleX = Math.sin(t * Math.PI * 3.0) * 0.55;
      const step = 3.1;
      px += Math.cos(angleY) * step * Math.cos(angleX);
      py += Math.sin(angleX) * step;
      pz += Math.sin(angleY) * step * Math.cos(angleX);
      x = px;
      y = py;
      z = pz;
    }

    // Gentle tertiary tether toward origin for globular visual balance
    px *= 0.985;
    py *= 0.985;
    pz *= 0.985;

    // Pseudo confidence is intentionally 0 for schematic previews
    residues.push({
      index: i,
      resi: i + 1,
      resn: chars[i],
      chain: "A",
      x,
      y,
      z,
      bfactor: 0,
      ss: mode,
    });
  }

  // Center around centroid
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const r of residues) {
    cx += r.x;
    cy += r.y;
    cz += r.z;
  }
  cx /= residues.length;
  cy /= residues.length;
  cz /= residues.length;
  for (const r of residues) {
    r.x -= cx;
    r.y -= cy;
    r.z -= cz;
  }

  return {
    residues,
    chains: ["A"],
    source: "sequence_preview",
    isAlphaFold: false,
    label,
    sequence: chars.join(""),
  };
}
