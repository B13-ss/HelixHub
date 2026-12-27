/**
 * Core biophysical constants, substitution matrices, pKa scales,
 * motif definitions, and peer-reviewed method references.
 */

export const STANDARD_AA = [
  'A', 'R', 'N', 'D', 'C',
  'Q', 'E', 'G', 'H', 'I',
  'L', 'K', 'M', 'F', 'P',
  'S', 'T', 'W', 'Y', 'V',
] as const;

export type AminoAcid = (typeof STANDARD_AA)[number];

export const AA_SET = new Set<string>(STANDARD_AA);
export const AMBIGUOUS_AA_SET = new Set<string>(['B', 'Z', 'J', 'X', 'U', 'O']);

export const AA_NAMES: Record<AminoAcid, { three: string; full: string; category: AACategory }> = {
  A: { three: 'Ala', full: 'Alanine', category: 'hydrophobic' },
  R: { three: 'Arg', full: 'Arginine', category: 'positive' },
  N: { three: 'Asn', full: 'Asparagine', category: 'polar' },
  D: { three: 'Asp', full: 'Aspartate', category: 'negative' },
  C: { three: 'Cys', full: 'Cysteine', category: 'special' },
  Q: { three: 'Gln', full: 'Glutamine', category: 'polar' },
  E: { three: 'Glu', full: 'Glutamate', category: 'negative' },
  G: { three: 'Gly', full: 'Glycine', category: 'special' },
  H: { three: 'His', full: 'Histidine', category: 'positive' },
  I: { three: 'Ile', full: 'Isoleucine', category: 'hydrophobic' },
  L: { three: 'Leu', full: 'Leucine', category: 'hydrophobic' },
  K: { three: 'Lys', full: 'Lysine', category: 'positive' },
  M: { three: 'Met', full: 'Methionine', category: 'hydrophobic' },
  F: { three: 'Phe', full: 'Phenylalanine', category: 'aromatic' },
  P: { three: 'Pro', full: 'Proline', category: 'special' },
  S: { three: 'Ser', full: 'Serine', category: 'polar' },
  T: { three: 'Thr', full: 'Threonine', category: 'polar' },
  W: { three: 'Trp', full: 'Tryptophan', category: 'aromatic' },
  Y: { three: 'Tyr', full: 'Tyrosine', category: 'aromatic' },
  V: { three: 'Val', full: 'Valine', category: 'hydrophobic' },
};

export type AACategory = 'hydrophobic' | 'aromatic' | 'polar' | 'positive' | 'negative' | 'special';

export const THREE_TO_ONE: Record<string, string> = {
  ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C',
  GLN: 'Q', GLU: 'E', GLY: 'G', HIS: 'H', ILE: 'I',
  LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F', PRO: 'P',
  SER: 'S', THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
  MSE: 'M', SEC: 'U', PYL: 'O',
};

/**
 * Average residue molecular masses (Da) without H2O (ExPASy / IUPAC standard).
 * Add H2O_AVERAGE (18.01528) once for intact polypeptide chain.
 */
export const AA_MASS_AVERAGE: Record<AminoAcid, number> = {
  A: 71.0788, R: 156.1875, N: 114.1038, D: 115.0886, C: 103.1388,
  Q: 128.1307, E: 129.1155, G: 57.0519, H: 137.1411, I: 113.1594,
  L: 113.1594, K: 128.1741, M: 131.1926, F: 147.1766, P: 97.1167,
  S: 87.0782, T: 101.1051, W: 186.2132, Y: 163.1760, V: 99.1326,
};

export const AA_MASS_MONOISOTOPIC: Record<AminoAcid, number> = {
  A: 71.03711, R: 156.10111, N: 114.04293, D: 115.02694, C: 103.00919,
  Q: 128.05858, E: 129.04259, G: 57.02146, H: 137.05891, I: 113.08406,
  L: 113.08406, K: 128.09496, M: 131.04049, F: 147.06841, P: 97.05276,
  S: 87.03203, T: 101.04768, W: 186.07931, Y: 163.06333, V: 99.06841,
};

export const H2O_AVERAGE = 18.01528;
export const H2O_MONOISOTOPIC = 18.01056;

/**
 * Kyte-Doolittle hydropathy index (Kyte & Doolittle, 1982, J Mol Biol 157:105-132).
 */
export const KYTE_DOOLITTLE: Record<AminoAcid, number> = {
  I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5,
  M: 1.9, A: 1.8, G: -0.4, T: -0.7, S: -0.8,
  W: -0.9, Y: -1.3, P: -1.6, H: -3.2, E: -3.5,
  Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5,
};

/**
 * Grantham (1974) amino acid physicochemical properties:
 * composition (c), polarity (p), and molecular volume (v).
 * Exact formula: D = sqrt(1.833*(c1-c2)^2 + 0.1018*(p1-p2)^2 + 0.000399*(v1-v2)^2)
 */
export const GRANTHAM_PROPS: Record<AminoAcid, { c: number; p: number; v: number }> = {
  S: { c: 1.42, p: 9.2, v: 32 },
  R: { c: 0.65, p: 10.5, v: 124 },
  L: { c: 0.0, p: 4.9, v: 111 },
  P: { c: 0.39, p: 8.0, v: 32.5 },
  T: { c: 0.71, p: 8.6, v: 61 },
  A: { c: 0.0, p: 8.1, v: 31 },
  V: { c: 0.0, p: 5.9, v: 84 },
  G: { c: 0.74, p: 9.0, v: 3 },
  I: { c: 0.0, p: 5.2, v: 111 },
  F: { c: 0.0, p: 5.2, v: 132 },
  Y: { c: 0.2, p: 6.2, v: 136 },
  C: { c: 2.75, p: 5.5, v: 55 },
  H: { c: 0.58, p: 10.4, v: 96 },
  Q: { c: 0.89, p: 10.5, v: 85 },
  N: { c: 1.33, p: 11.6, v: 56 },
  K: { c: 0.33, p: 11.3, v: 119 },
  D: { c: 1.38, p: 13.0, v: 54 },
  E: { c: 0.92, p: 12.3, v: 83 },
  M: { c: 0.0, p: 5.7, v: 105 },
  W: { c: 0.13, p: 5.4, v: 170 },
};

export function granthamDistance(a: AminoAcid, b: AminoAcid): number {
  if (a === b) return 0;
  const pa = GRANTHAM_PROPS[a];
  const pb = GRANTHAM_PROPS[b];
  const d = Math.sqrt(
    1.833 * (pa.c - pb.c) ** 2 +
    0.1018 * (pa.p - pb.p) ** 2 +
    0.000399 * (pa.v - pb.v) ** 2
  );
  // Grantham (1974) reported scale factor 50.723 normalized so mean = 100
  return Math.round(50.723 * d);
}

/**
 * pKa scales for Henderson-Hasselbalch isoelectric point calculation.
 */
export type PkaScaleName = 'EMBOSS' | 'Lehninger' | 'IPC_protein';

export interface PkaSet {
  label: string;
  nTerm: number;
  cTerm: number;
  C: number;
  D: number;
  E: number;
  H: number;
  K: number;
  R: number;
  Y: number;
  citation: string;
}

export const PKA_SCALES: Record<PkaScaleName, PkaSet> = {
  EMBOSS: {
    label: 'EMBOSS',
    nTerm: 8.6,
    cTerm: 3.6,
    C: 8.5,
    D: 3.9,
    E: 4.1,
    H: 6.5,
    K: 10.8,
    R: 12.5,
    Y: 10.1,
    citation: 'Rice et al. (2000), EMBOSS iep',
  },
  Lehninger: {
    label: 'Lehninger',
    nTerm: 9.69,
    cTerm: 2.34,
    C: 8.33,
    D: 3.86,
    E: 4.25,
    H: 6.0,
    K: 10.5,
    R: 12.4,
    Y: 10.0,
    citation: 'Nelson & Cox, Lehninger Principles of Biochemistry',
  },
  IPC_protein: {
    label: 'IPC Protein',
    nTerm: 9.094,
    cTerm: 2.869,
    C: 7.555,
    D: 3.872,
    E: 4.412,
    H: 5.637,
    K: 9.052,
    R: 11.84,
    Y: 10.85,
    citation: 'Kozlowski (2016), Biol Direct 11:55',
  },
};

/**
 * Exact BLOSUM62 substitution matrix (Henikoff & Henikoff, 1992, PNAS 89:10915-10919).
 * Indexed by BLOSUM_ORDER.
 */
const BLOSUM_ORDER = 'ARNDCQEGHILKMFPSTWYV';
const BLOSUM_ROWS: number[][] = [
  [ 4,-1,-2,-2, 0,-1,-1, 0,-2,-1,-1,-1,-1,-2,-1, 1, 0,-3,-2, 0], // A
  [-1, 5, 0,-2,-3, 1, 0,-2, 0,-3,-2, 2,-1,-3,-2,-1,-1,-3,-2,-3], // R
  [-2, 0, 6, 1,-3, 0, 0, 0, 1,-3,-3, 0,-2,-3,-2, 1, 0,-4,-2,-3], // N
  [-2,-2, 1, 6,-3, 0, 2,-1,-1,-3,-4,-1,-3,-3,-1, 0,-1,-4,-3,-3], // D
  [ 0,-3,-3,-3, 9,-3,-4,-3,-3,-1,-1,-3,-1,-2,-3,-1,-1,-2,-2,-1], // C
  [-1, 1, 0, 0,-3, 5, 2,-2, 0,-3,-2, 1, 0,-3,-1, 0,-1,-2,-1,-2], // Q
  [-1, 0, 0, 2,-4, 2, 5,-2, 0,-3,-3, 1,-2,-3,-1, 0,-1,-3,-2,-2], // E
  [ 0,-2, 0,-1,-3,-2,-2, 6,-2,-4,-4,-2,-3,-3,-2, 0,-2,-2,-3,-3], // G
  [-2, 0, 1,-1,-3, 0, 0,-2, 8,-3,-3,-1,-2,-1,-2,-1,-2,-2, 2,-3], // H
  [-1,-3,-3,-3,-1,-3,-3,-4,-3, 4, 2,-3, 1, 0,-3,-2,-1,-3,-1, 3], // I
  [-1,-2,-3,-4,-1,-2,-3,-4,-3, 2, 4,-2, 2, 0,-3,-2,-1,-2,-1, 1], // L
  [-1, 2, 0,-1,-3, 1, 1,-2,-1,-3,-2, 5,-1,-3,-1, 0,-1,-3,-2,-2], // K
  [-1,-1,-2,-3,-1, 0,-2,-3,-2, 1, 2,-1, 5, 0,-2,-1,-1,-1,-1, 1], // M
  [-2,-3,-3,-3,-2,-3,-3,-3,-1, 0, 0,-3, 0, 6,-4,-2,-2, 1, 3,-1], // F
  [-1,-2,-2,-1,-3,-1,-1,-2,-2,-3,-3,-1,-2,-4, 7,-1,-1,-4,-3,-2], // P
  [ 1,-1, 1, 0,-1, 0, 0, 0,-1,-2,-2, 0,-1,-2,-1, 4, 1,-3,-2,-2], // S
  [ 0,-1, 0,-1,-1,-1,-1,-2,-2,-1,-1,-1,-1,-2,-1, 1, 5,-2,-2, 0], // T
  [-3,-3,-4,-4,-2,-2,-3,-2,-2,-3,-2,-3,-1, 1,-4,-3,-2,11, 2,-3], // W
  [-2,-2,-2,-3,-2,-1,-2,-3, 2,-1,-1,-2,-1, 3,-3,-2,-2, 2, 7,-1], // Y
  [ 0,-3,-3,-3,-1,-2,-2,-3,-3, 3, 1,-2, 1,-1,-2,-2, 0,-3,-1, 4], // V
];

const BLOSUM_INDEX: Record<string, number> = {};
for (let i = 0; i < BLOSUM_ORDER.length; i++) {
  BLOSUM_INDEX[BLOSUM_ORDER[i]] = i;
}

export function blosum62Score(a: string, b: string): number {
  const ia = BLOSUM_INDEX[a.toUpperCase()];
  const ib = BLOSUM_INDEX[b.toUpperCase()];
  if (ia === undefined || ib === undefined) return -1;
  return BLOSUM_ROWS[ia][ib];
}

/**
 * Guruprasad et al. (1990) Dipeptide Instability Weight Values (DIWV)
 * for non-1.0 entries, matching Biopython's ProteinAnalysis.instability_index().
 */
export const DIWV: Record<string, number> = {
  WW: 1.0, WC: 1.0, WM: 24.68, WH: 24.68, WY: 1.0, WF: 1.0, WQ: 1.0, WN: 13.34, WI: 1.0, WR: 1.0, WD: 1.0, WP: 1.0, WT: -14.03, WK: 1.0, WE: 1.0, WV: -7.49, WS: 1.0, WG: -9.37, WA: -14.03, WL: 13.34,
  CW: 24.68, CC: 1.0, CM: 33.60, CH: 33.60, CY: 1.0, CF: 1.0, CQ: -6.54, CN: 1.0, CI: 1.0, CR: 1.0, CD: 20.26, CP: 20.26, CT: 33.60, CK: 1.0, CE: 1.0, CV: -6.54, CS: 1.0, CG: 1.0, CA: 1.0, CL: 20.26,
  MW: 1.0, MC: 1.0, MM: -1.88, MH: 58.28, MY: 24.68, MF: 1.0, MQ: -6.54, MN: 1.0, MI: 1.0, MR: -6.54, MD: 1.0, MP: 44.94, MT: -1.88, MK: 1.0, ME: 1.0, MV: 1.0, MS: 44.94, MG: 1.0, MA: 13.34, ML: 1.0,
  HW: -1.88, HC: 1.0, HM: 1.0, HH: 1.0, HY: 44.94, HF: -9.37, HQ: 1.0, HN: 24.68, HI: 44.94, HR: 1.0, HD: 1.0, HP: -1.88, HT: -6.54, HK: 24.68, HE: 1.0, HV: 1.0, HS: 1.0, HG: -9.37, HA: 1.0, HL: 1.0,
  YW: -9.37, YC: 1.0, YM: 44.94, YH: 13.34, YY: 13.34, YF: 1.0, YQ: 1.0, YN: 1.0, YI: 1.0, YR: -15.91, YD: 24.68, YP: 13.34, YT: -7.49, YK: 1.0, YE: -6.54, YV: 1.0, YS: 1.0, YG: -7.49, YA: 24.68, YL: 1.0,
  FW: 1.0, FC: 1.0, FM: 1.0, FH: 1.0, FY: 33.60, FF: 1.0, FQ: 1.0, FN: 1.0, FI: 1.0, FR: 1.0, FD: 13.34, FP: 20.26, FT: 1.0, FK: -14.03, FE: 1.0, FV: 1.0, FS: 1.0, FG: 1.0, FA: 1.0, FL: 1.0,
  QW: 1.0, QC: -6.54, QM: 1.0, QH: 1.0, QY: -6.54, QF: -6.54, QQ: 20.26, QN: 1.0, QI: 1.0, QR: 1.0, QD: 20.26, QP: 20.26, QT: 1.0, QK: 1.0, QE: 20.26, QV: -6.54, QS: 44.94, QG: 1.0, QA: 1.0, QL: 1.0,
  NW: -9.37, NC: -1.88, NM: 1.0, NH: 1.0, NY: 1.0, NF: -14.03, NQ: -6.54, NN: 1.0, NI: 44.94, NR: 1.0, ND: 1.0, NP: -1.88, NT: -7.49, NK: 24.68, NE: 1.0, NV: 1.0, NS: 1.0, NG: -14.03, NA: 1.0, NL: 1.0,
  IW: 1.0, IC: 1.0, IM: 1.0, IH: 13.34, IY: 1.0, IF: 1.0, IQ: 1.0, IN: 1.0, II: 1.0, IR: 1.0, ID: 1.0, IP: -1.88, IT: 1.0, IK: -7.49, IE: 44.94, IV: -7.49, IS: 1.0, IG: 1.0, IA: 1.0, IL: 20.26,
  RW: 58.28, RC: 1.0, RM: 1.0, RH: 20.26, RY: -6.54, RF: 1.0, RQ: 20.26, RN: 13.34, RI: 1.0, RR: 58.28, RD: 1.0, RP: 20.26, RT: 1.0, RK: 1.0, RE: 1.0, RV: 1.0, RS: 44.94, RG: -7.49, RA: 1.0, RL: 1.0,
  DW: 1.0, DC: 1.0, DM: 1.0, DH: 1.0, DY: 1.0, DF: -6.54, DQ: 1.0, DN: 1.0, DI: 1.0, DR: -6.54, DD: 1.0, DP: 1.0, DT: -14.03, DK: -7.49, DE: 1.0, DV: 1.0, DS: 20.26, DG: 1.0, DA: 1.0, DL: 1.0,
  PW: -1.88, PC: -6.54, PM: -6.54, PH: 1.0, PY: 1.0, PF: 20.26, PQ: 20.26, PN: 1.0, PI: 1.0, PR: -6.54, PD: -6.54, PP: 20.26, PT: 1.0, PK: 1.0, PE: 18.38, PV: 20.26, PS: 20.26, PG: 1.0, PA: 20.26, PL: 1.0,
  TW: -14.03, TC: 1.0, TM: 1.0, TH: 1.0, TY: 1.0, TF: 13.34, TQ: -6.54, TN: -14.03, TI: 1.0, TR: 1.0, TD: 1.0, TP: 1.0, TT: 1.0, TK: 1.0, TE: 20.26, TV: 1.0, TS: 1.0, TG: -7.49, TA: 1.0, TL: 1.0,
  KW: 1.0, KC: 1.0, KM: 33.60, KH: 1.0, KY: 1.0, KF: 1.0, KQ: 24.68, KN: 1.0, KI: -7.49, KR: 33.60, KD: 1.0, KP: -6.54, KT: 1.0, KK: 1.0, KE: 1.0, KV: -7.49, KS: 1.0, KG: -7.49, KA: 1.0, KL: -7.49,
  EW: -14.03, EC: 44.94, EM: 1.0, EH: -6.54, EY: 1.0, EF: 1.0, EQ: 20.26, EN: 1.0, EI: 20.26, ER: 1.0, ED: 20.26, EP: 20.26, ET: 1.0, EK: 1.0, EE: 33.60, EV: 1.0, ES: 20.26, EG: 1.0, EA: 1.0, EL: 1.0,
  VW: 1.0, VC: 1.0, VM: 1.0, VH: 1.0, VY: -6.54, VF: 1.0, VQ: 1.0, VN: 1.0, VI: 1.0, VR: 1.0, VD: -14.03, VP: 20.26, VT: -7.49, VK: -1.88, VE: 1.0, VV: 1.0, VS: 1.0, VG: -7.49, VA: 1.0, VL: 1.0,
  SW: 1.0, SC: 33.60, SM: 1.0, SH: 1.0, SY: 1.0, SF: 1.0, SQ: 20.26, SN: 1.0, SI: 1.0, SR: 20.26, SD: 1.0, SP: 44.94, ST: 1.0, SK: 1.0, SE: 20.26, SV: 1.0, SS: 20.26, SG: 1.0, SA: 1.0, SL: 1.0,
  GW: 13.34, GC: 1.0, GM: 1.0, GH: 1.0, GY: -7.49, GF: 1.0, GQ: 1.0, GN: -7.49, GI: -7.49, GR: 1.0, GD: 1.0, GP: 1.0, GT: -7.49, GK: -7.49, GE: -6.54, GV: 1.0, GS: 1.0, GG: 13.34, GA: -7.49, GL: 1.0,
  AW: 1.0, AC: 44.94, AM: 1.0, AH: -7.49, AY: 1.0, AF: 1.0, AQ: 1.0, AN: 1.0, AI: 1.0, AR: 1.0, AD: -7.49, AP: 20.26, AT: 1.0, AK: 1.0, AE: 1.0, AV: 1.0, AS: 1.0, AG: 1.0, AA: 1.0, AL: 1.0,
  LW: 24.68, LC: 1.0, LM: 1.0, LH: 1.0, LY: 1.0, LF: 1.0, LQ: 33.60, LN: 1.0, LI: 1.0, LR: 20.26, LD: 1.0, LP: 20.26, LT: 1.0, LK: -7.49, LE: 1.0, LV: 1.0, LS: 1.0, LG: 1.0, LA: 1.0, LL: 1.0,
};

export interface MotifDefinition {
  id: string;
  name: string;
  prosite: string;
  regex: string;
  category: string;
  description: string;
}

export const PROSITE_MOTIFS: MotifDefinition[] = [
  {
    id: 'PS00001',
    name: 'N-glycosylation site',
    prosite: 'N-{P}-[ST]-{P}',
    regex: 'N[^P][ST][^P]',
    category: 'Post-translational',
    description: 'Consensus Asn-linked glycosylation sequon (short motif; high false-positive rate in cytosolic proteins).',
  },
  {
    id: 'PS00004',
    name: 'cAMP/cGMP-dependent kinase (PKA)',
    prosite: '[RK](2)-x-[ST]',
    regex: '[RK]{2}.[ST]',
    category: 'Phosphorylation',
    description: 'Canonical dibasic recognition site for PKA/PKG phosphorylation.',
  },
  {
    id: 'PS00005',
    name: 'Protein kinase C (PKC)',
    prosite: '[ST]-x-[RK]',
    regex: '[ST].[RK]',
    category: 'Phosphorylation',
    description: 'Short Ser/Thr phosphorylation motif targeted by PKC family kinases.',
  },
  {
    id: 'PS00006',
    name: 'Casein kinase II (CK2)',
    prosite: '[ST]-x(2)-[DE]',
    regex: '[ST]..[DE]',
    category: 'Phosphorylation',
    description: 'Acidophilic Ser/Thr phosphorylation consensus motif.',
  },
  {
    id: 'PS00008',
    name: 'N-myristoylation site',
    prosite: 'G-{EDRKHPFYW}-x(2)-[STAGCN]-{P}',
    regex: 'G[^EDRKHPFYW]..[STAGCN][^P]',
    category: 'Lipidation',
    description: 'Potential co-translational myristoylation motif (typically relevant near N-terminus after initiator Met cleavage).',
  },
  {
    id: 'PS00016',
    name: 'RGD cell attachment',
    prosite: 'R-G-D',
    regex: 'RGD',
    category: 'Binding',
    description: 'Integrin-binding tripeptide sequence common in extracellular matrix proteins.',
  },
  {
    id: 'PS00028',
    name: 'Zinc finger C2H2 type',
    prosite: 'C-x(2,4)-C-x(3)-[LIVMFYWC]-x(8)-H-x(3,5)-H',
    regex: 'C.{2,4}C...[LIVMFYWC].{8}H.{3,5}H',
    category: 'Domain',
    description: 'Classical C2H2 DNA-binding zinc finger coordination pattern.',
  },
  {
    id: 'PS00029',
    name: 'Leucine zipper pattern',
    prosite: 'L-x(6)-L-x(6)-L-x(6)-L',
    regex: 'L.{6}L.{6}L.{6}L',
    category: 'Structural',
    description: 'Heptad leucine repeat associated with coiled-coil dimerization (requires helical context verification).',
  },
  {
    id: 'PS00014',
    name: 'ER retention signal (KDEL)',
    prosite: '[KRHQSA]-[DENQ]-E-L$',
    regex: '[KRHQSA][DENQ]EL$',
    category: 'Targeting',
    description: 'C-terminal endoplasmic reticulum lumen retention tetrapeptide.',
  },
  {
    id: 'PS00017',
    name: 'ATP/GTP-binding P-loop',
    prosite: '[AG]-x(4)-G-K-[ST]',
    regex: '[AG].{4}GK[ST]',
    category: 'Binding',
    description: 'Walker A phosphate-binding loop motif found in ATPases and GTPases.',
  },
];

export interface MethodReference {
  id: string;
  authors: string;
  year: number;
  title: string;
  journal: string;
  usedFor: string;
}

export const METHOD_REFERENCES: MethodReference[] = [
  {
    id: 'kyte1982',
    authors: 'Kyte J, Doolittle RF',
    year: 1982,
    title: 'A simple method for displaying the hydropathic character of a protein',
    journal: 'J Mol Biol 157(1):105–132',
    usedFor: 'GRAVY score and sliding-window hydropathy profile',
  },
  {
    id: 'guruprasad1990',
    authors: 'Guruprasad K, Reddy BV, Pandit MW',
    year: 1990,
    title: 'Correlation between stability of a protein and its dipeptide composition',
    journal: 'Protein Eng 4(2):155–161',
    usedFor: 'Instability Index (DIWV)',
  },
  {
    id: 'ikai1980',
    authors: 'Ikai A',
    year: 1980,
    title: 'Thermostability and aliphatic index of globular proteins',
    journal: 'J Biochem 88(6):1895–1898',
    usedFor: 'Aliphatic Index',
  },
  {
    id: 'pace1995',
    authors: 'Pace CN, Vajdos F, Fee L, Grimsley G, Gray T',
    year: 1995,
    title: 'How to measure and predict the molar absorption coefficient of a protein',
    journal: 'Protein Sci 4(11):2411–2423',
    usedFor: 'A280 molar extinction coefficient (reduced and oxidized)',
  },
  {
    id: 'henikoff1992',
    authors: 'Henikoff S, Henikoff JG',
    year: 1992,
    title: 'Amino acid substitution matrices from protein blocks',
    journal: 'PNAS 89(22):10915–10919',
    usedFor: 'BLOSUM62 alignment and substitution scoring',
  },
  {
    id: 'grantham1974',
    authors: 'Grantham R',
    year: 1974,
    title: 'Amino acid difference formula to help explain protein evolution',
    journal: 'Science 185(4154):862–864',
    usedFor: 'Physicochemical substitution distance',
  },
  {
    id: 'kabsch1976',
    authors: 'Kabsch W; Horn BKP',
    year: 1987,
    title: 'Closed-form solution of absolute orientation using unit quaternions',
    journal: 'J Opt Soc Am A 4(4):629–642',
    usedFor: 'Optimal rigid-body structural superposition and RMSD',
  },
];
