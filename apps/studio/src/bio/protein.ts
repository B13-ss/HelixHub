import {
  AA_MASS_AVERAGE,
  AA_MASS_MONOISOTOPIC,
  AA_NAMES,
  AA_SET,
  AMBIGUOUS_AA_SET,
  AminoAcid,
  blosum62Score,
  DIWV,
  H2O_AVERAGE,
  H2O_MONOISOTOPIC,
  KYTE_DOOLITTLE,
  PKA_SCALES,
  PkaScaleName,
  PROSITE_MOTIFS,
  STANDARD_AA,
} from './constants';

export interface ParsedFastaRecord {
  id: string;
  header: string;
  accession?: string;
  entryName?: string;
  organism?: string;
  gene?: string;
  description: string;
  rawSequence: string;
  sequence: string;
  warnings: string[];
}

export interface SequenceValidationResult {
  valid: boolean;
  sequence: string;
  length: number;
  standardCount: number;
  ambiguousChars: Array<{ char: string; count: number; positions: number[] }>;
  invalidChars: Array<{ char: string; count: number; positions: number[] }>;
  gapsRemoved: number;
  errors: string[];
  warnings: string[];
}

export interface CompositionRow {
  aa: AminoAcid;
  three: string;
  full: string;
  category: string;
  count: number;
  percent: number;
  hydropathy: number;
}

export interface SlidingPoint {
  position: number;
  windowStart: number;
  windowEnd: number;
  residue: string;
  value: number;
}

export interface ChargePoint {
  pH: number;
  charge: number;
}

export interface MotifHit {
  motifId: string;
  name: string;
  prosite: string;
  category: string;
  description: string;
  start: number; // 1-based inclusive
  end: number;   // 1-based inclusive
  matched: string;
}

export interface ProteinProfile {
  sequence: string;
  length: number;
  sha256: string;
  molecularWeightAvgDa: number;
  molecularWeightMonoDa: number;
  isoelectricPoint: number;
  pkaScale: PkaScaleName;
  pH: number;
  netChargeAtPH: number;
  gravy: number;
  instabilityIndex: number;
  stabilityClass: 'Stable' | 'Unstable' | 'Insufficient length';
  aliphaticIndex: number;
  extinctionReduced: number;
  extinctionOxidized: number;
  abs01Reduced: number;
  abs01Oxidized: number;
  aromaticity: number;
  composition: CompositionRow[];
  categoryBreakdown: Array<{ category: string; count: number; percent: number }>;
  hydropathyProfile: SlidingPoint[];
  chargeProfile: SlidingPoint[];
  chargeCurve: ChargePoint[];
  hydropathyWindow: number;
  warnings: string[];
  limitations: string[];
  computedAt: string;
  engineVersion: string;
}

export interface AlignmentResult {
  mode: 'global' | 'local';
  matrix: 'BLOSUM62';
  gapOpen: number;
  gapExtend: number;
  score: number;
  alignedA: string;
  alignedB: string;
  midline: string;
  alignedLength: number;
  identicalCount: number;
  similarCount: number;
  gapCount: number;
  percentIdentity: number;
  percentSimilarity: number;
  startA: number;
  endA: number;
  startB: number;
  endB: number;
}

/**
 * Pure deterministic SHA-256 hex digest (works identically in browser & Node.js).
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Parse one or more FASTA records (or a raw sequence string without header).
 */
export function parseFasta(text: string): ParsedFastaRecord[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const lines = trimmed.split(/\r?\n/);
  const records: ParsedFastaRecord[] = [];
  let currentHeader: string | null = null;
  let seqLines: string[] = [];

  const flush = () => {
    if (currentHeader === null && seqLines.length === 0) return;
    const header = currentHeader ?? 'unnamed_sequence';
    const rawSequence = seqLines.join('');
    const sequence = rawSequence.replace(/[\s0-9]/g, '').replace(/\*+$/g, '').toUpperCase();
    const warnings: string[] = [];
    if (/\*/.test(rawSequence.replace(/\*+$/g, ''))) {
      warnings.push('Internal stop codon symbol (*) detected inside sequence.');
    }
    if (/[-\.]/.test(rawSequence)) {
      warnings.push('Gap characters (- or .) detected; aligned FASTA requires stripping for single-chain physics.');
    }

    let accession: string | undefined;
    let entryName: string | undefined;
    let id = header.split(/\s+/)[0] || 'unnamed_sequence';
    let description = header.slice(id.length).trim();

    const spMatch = header.match(/^(?:sp|tr)\|([A-Z0-9-]+)\|([A-Z0-9_]+)\s*(.*)$/i);
    if (spMatch) {
      accession = spMatch[1];
      entryName = spMatch[2];
      id = accession;
      description = spMatch[3]?.trim() || entryName;
    }

    const osMatch = description.match(/OS=([^=]+?)(?:\s+[A-Z]{2}=|$)/);
    const gnMatch = description.match(/GN=([^\s]+)/);

    records.push({
      id,
      header,
      accession,
      entryName,
      organism: osMatch ? osMatch[1].trim() : undefined,
      gene: gnMatch ? gnMatch[1].trim() : undefined,
      description: description || id,
      rawSequence,
      sequence,
      warnings,
    });
  };

  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith(';')) continue;
    if (clean.startsWith('>')) {
      flush();
      currentHeader = clean.slice(1).trim();
      seqLines = [];
    } else {
      seqLines.push(clean);
    }
  }
  flush();
  return records;
}

/**
 * Validate a protein amino acid sequence strictly against IUPAC codes.
 */
export function validateProteinSequence(raw: string): SequenceValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!raw || !raw.trim()) {
    return {
      valid: false,
      sequence: '',
      length: 0,
      standardCount: 0,
      ambiguousChars: [],
      invalidChars: [],
      gapsRemoved: 0,
      errors: ['Sequence input is empty. Provide a valid amino acid sequence or FASTA record.'],
      warnings: [],
    };
  }

  let body = raw.trim();
  if (body.startsWith('>')) {
    const parsed = parseFasta(body);
    if (parsed.length === 0) {
      return {
        valid: false,
        sequence: '',
        length: 0,
        standardCount: 0,
        ambiguousChars: [],
        invalidChars: [],
        gapsRemoved: 0,
        errors: ['FASTA header found without sequence residues.'],
        warnings: [],
      };
    }
    body = parsed[0].sequence;
  }

  const stripped = body.replace(/[\s0-9]/g, '').toUpperCase();
  const gapsRemoved = (stripped.match(/[-\.]/g) || []).length;
  const noGaps = stripped.replace(/[-\.]/g, '').replace(/\*+$/g, '');

  const ambigMap = new Map<string, number[]>();
  const invalidMap = new Map<string, number[]>();
  let standardCount = 0;

  for (let i = 0; i < noGaps.length; i++) {
    const ch = noGaps[i];
    if (AA_SET.has(ch)) {
      standardCount++;
    } else if (AMBIGUOUS_AA_SET.has(ch)) {
      const list = ambigMap.get(ch) ?? [];
      list.push(i + 1);
      ambigMap.set(ch, list);
    } else {
      const list = invalidMap.get(ch) ?? [];
      list.push(i + 1);
      invalidMap.set(ch, list);
    }
  }

  const ambiguousChars = Array.from(ambigMap.entries()).map(([char, positions]) => ({
    char,
    count: positions.length,
    positions,
  }));
  const invalidChars = Array.from(invalidMap.entries()).map(([char, positions]) => ({
    char,
    count: positions.length,
    positions,
  }));

  if (noGaps.length === 0) {
    errors.push('No amino acid residues remained after stripping whitespace and gaps.');
  }
  if (invalidChars.length > 0) {
    const summary = invalidChars.map((c) => `'${c.char}' (${c.count}×)`).join(', ');
    errors.push(`Invalid non-IUPAC character(s) detected: ${summary}.`);
  }
  if (gapsRemoved > 0) {
    warnings.push(`Removed ${gapsRemoved} gap character(s) (- / .) before physicochemical calculations.`);
  }
  if (ambiguousChars.length > 0) {
    const summary = ambiguousChars.map((c) => `'${c.char}' (${c.count}×)`).join(', ');
    warnings.push(
      `Ambiguous residue code(s) present (${summary}); excluded from exact mass, pI, hydropathy, and DIWV totals.`
    );
  }
  if (noGaps.length > 0 && noGaps.length < 5) {
    warnings.push('Sequence is shorter than 5 residues; sliding-window and instability estimates have limited statistical meaning.');
  }
  if (noGaps.length > 0 && /^[ACGTUN]+$/.test(noGaps) && noGaps.length >= 18) {
    warnings.push('Input contains exclusively A/C/G/T/U/N characters — confirm this is a protein sequence rather than nucleotide DNA/RNA.');
  }

  return {
    valid: errors.length === 0,
    sequence: noGaps,
    length: noGaps.length,
    standardCount,
    ambiguousChars,
    invalidChars,
    gapsRemoved,
    errors,
    warnings,
  };
}

/**
 * Henderson-Hasselbalch net charge of a protein at a given pH.
 */
export function netChargeAtPH(
  counts: Record<AminoAcid, number>,
  pH: number,
  scale: PkaScaleName = 'EMBOSS'
): number {
  const pka = PKA_SCALES[scale];
  const pos = (pk: number) => 1 / (1 + Math.pow(10, pH - pk));
  const neg = (pk: number) => 1 / (1 + Math.pow(10, pk - pH));

  const positive =
    pos(pka.nTerm) +
    counts.K * pos(pka.K) +
    counts.R * pos(pka.R) +
    counts.H * pos(pka.H);
  const negative =
    neg(pka.cTerm) +
    counts.D * neg(pka.D) +
    counts.E * neg(pka.E) +
    counts.C * neg(pka.C) +
    counts.Y * neg(pka.Y);

  return positive - negative;
}

/**
 * Bisection solver for theoretical isoelectric point (pI).
 */
export function calculateIsoelectricPoint(
  counts: Record<AminoAcid, number>,
  scale: PkaScaleName = 'EMBOSS'
): number {
  let lo = 0.0;
  let hi = 14.0;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    const chg = netChargeAtPH(counts, mid, scale);
    if (chg > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
    if (hi - lo < 1e-5) break;
  }
  return (lo + hi) / 2;
}

export function countAminoAcids(sequence: string): Record<AminoAcid, number> {
  const counts = {} as Record<AminoAcid, number>;
  for (const aa of STANDARD_AA) counts[aa] = 0;
  for (const ch of sequence.toUpperCase()) {
    if (AA_SET.has(ch)) counts[ch as AminoAcid]++;
  }
  return counts;
}

/**
 * Compute comprehensive biophysical protein profile.
 */
export function analyzeProteinSequence(
  rawSequence: string,
  options?: { pkaScale?: PkaScaleName; pH?: number; hydropathyWindow?: number }
): ProteinProfile {
  const pkaScale = options?.pkaScale ?? 'EMBOSS';
  const pH = options?.pH ?? 7.4;
  const requestedWindow = options?.hydropathyWindow ?? 9;
  const validation = validateProteinSequence(rawSequence);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const sequence = validation.sequence;
  const counts = countAminoAcids(sequence);
  const stdLen = Math.max(1, validation.standardCount);

  let mwAvg = H2O_AVERAGE;
  let mwMono = H2O_MONOISOTOPIC;
  let gravySum = 0;

  for (const aa of STANDARD_AA) {
    const c = counts[aa];
    mwAvg += c * AA_MASS_AVERAGE[aa];
    mwMono += c * AA_MASS_MONOISOTOPIC[aa];
    gravySum += c * KYTE_DOOLITTLE[aa];
  }

  const gravy = gravySum / stdLen;
  const isoelectricPoint = calculateIsoelectricPoint(counts, pkaScale);
  const chargeAtPH = netChargeAtPH(counts, pH, pkaScale);

  // Extinction coefficient at 280 nm (Pace et al., 1995)
  const extinctionReduced = counts.W * 5500 + counts.Y * 1490;
  const disulfides = Math.floor(counts.C / 2);
  const extinctionOxidized = extinctionReduced + disulfides * 125;
  const abs01Reduced = mwAvg > 0 ? extinctionReduced / mwAvg : 0;
  const abs01Oxidized = mwAvg > 0 ? extinctionOxidized / mwAvg : 0;

  // Aliphatic Index (Ikai, 1980): X(Ala) + 2.9*X(Val) + 3.9*(X(Ile) + X(Leu))
  const xA = (counts.A / stdLen) * 100;
  const xV = (counts.V / stdLen) * 100;
  const xI = (counts.I / stdLen) * 100;
  const xL = (counts.L / stdLen) * 100;
  const aliphaticIndex = xA + 2.9 * xV + 3.9 * (xI + xL);

  // Aromaticity (Lobry & Gautier, 1994): fraction of Phe + Trp + Tyr
  const aromaticity = (counts.F + counts.W + counts.Y) / stdLen;

  // Instability Index (Guruprasad et al., 1990)
  let diwvSum = 0;
  let pairCount = 0;
  for (let i = 0; i < sequence.length - 1; i++) {
    const pair = sequence[i] + sequence[i + 1];
    if (AA_SET.has(sequence[i]) && AA_SET.has(sequence[i + 1])) {
      diwvSum += DIWV[pair] ?? 1.0;
      pairCount++;
    }
  }
  const instabilityIndex = pairCount > 0 ? (10 / Math.max(1, validation.standardCount)) * diwvSum : 0;
  const stabilityClass =
    validation.standardCount < 2
      ? 'Insufficient length'
      : instabilityIndex < 40
        ? 'Stable'
        : 'Unstable';

  const composition: CompositionRow[] = STANDARD_AA.map((aa) => ({
    aa,
    three: AA_NAMES[aa].three,
    full: AA_NAMES[aa].full,
    category: AA_NAMES[aa].category,
    count: counts[aa],
    percent: (counts[aa] / stdLen) * 100,
    hydropathy: KYTE_DOOLITTLE[aa],
  }));

  const catTotals = new Map<string, number>();
  for (const row of composition) {
    catTotals.set(row.category, (catTotals.get(row.category) ?? 0) + row.count);
  }
  const categoryBreakdown = ['hydrophobic', 'aromatic', 'polar', 'positive', 'negative', 'special'].map((cat) => ({
    category: cat,
    count: catTotals.get(cat) ?? 0,
    percent: ((catTotals.get(cat) ?? 0) / stdLen) * 100,
  }));

  // Sliding window hydropathy & local charge profiles
  const win = Math.max(1, Math.min(requestedWindow, sequence.length));
  const half = Math.floor(win / 2);
  const hydropathyProfile: SlidingPoint[] = [];
  const chargeProfile: SlidingPoint[] = [];
  const pka = PKA_SCALES[pkaScale];

  for (let i = 0; i <= sequence.length - win; i++) {
    let hSum = 0;
    let hValid = 0;
    let cSum = 0;
    for (let j = i; j < i + win; j++) {
      const ch = sequence[j];
      if (AA_SET.has(ch)) {
        const aa = ch as AminoAcid;
        hSum += KYTE_DOOLITTLE[aa];
        hValid++;
        if (aa === 'K') cSum += 1 / (1 + Math.pow(10, pH - pka.K));
        else if (aa === 'R') cSum += 1 / (1 + Math.pow(10, pH - pka.R));
        else if (aa === 'H') cSum += 1 / (1 + Math.pow(10, pH - pka.H));
        else if (aa === 'D') cSum -= 1 / (1 + Math.pow(10, pka.D - pH));
        else if (aa === 'E') cSum -= 1 / (1 + Math.pow(10, pka.E - pH));
        else if (aa === 'C') cSum -= 1 / (1 + Math.pow(10, pka.C - pH));
        else if (aa === 'Y') cSum -= 1 / (1 + Math.pow(10, pka.Y - pH));
      }
    }
    const center = i + half + 1;
    hydropathyProfile.push({
      position: center,
      windowStart: i + 1,
      windowEnd: i + win,
      residue: sequence[center - 1],
      value: hValid > 0 ? hSum / hValid : 0,
    });
    chargeProfile.push({
      position: center,
      windowStart: i + 1,
      windowEnd: i + win,
      residue: sequence[center - 1],
      value: cSum / win,
    });
  }

  const chargeCurve: ChargePoint[] = [];
  for (let step = 0; step <= 28; step++) {
    const val = step * 0.5;
    chargeCurve.push({ pH: val, charge: netChargeAtPH(counts, val, pkaScale) });
  }

  const warnings = [...validation.warnings];
  if (counts.C >= 2) {
    warnings.push(
      `Contains ${counts.C} cysteine residues: oxidized A280 extinction assumes ${disulfides} disulfide bond(s) (${(disulfides * 2.016).toFixed(2)} Da mass shift not subtracted from reduced MW).`
    );
  }
  if (counts.W === 0 && counts.Y === 0) {
    warnings.push('No Trp or Tyr residues detected; UV absorbance at 280 nm is zero in reduced state.');
  }

  const limitations = [
    'Theoretical pI and charge assume isolated standard side-chain pKa values and ignore 3D electrostatic coupling, buried residues, and PTMs.',
    'Instability Index is a statistical dipeptide heuristic (Guruprasad et al. 1990) and does not directly measure thermodynamic ΔG_unfold or in vivo half-life.',
    'Molecular weight reflects the unmodified polypeptide backbone without signal peptide cleavage, glycosylation, phosphorylation, or disulfide hydrogen loss.',
  ];

  return {
    sequence,
    length: sequence.length,
    sha256: sha256Hex(sequence),
    molecularWeightAvgDa: mwAvg,
    molecularWeightMonoDa: mwMono,
    isoelectricPoint,
    pkaScale,
    pH,
    netChargeAtPH: chargeAtPH,
    gravy,
    instabilityIndex,
    stabilityClass,
    aliphaticIndex,
    extinctionReduced,
    extinctionOxidized,
    abs01Reduced,
    abs01Oxidized,
    aromaticity,
    composition,
    categoryBreakdown,
    hydropathyProfile,
    chargeProfile,
    chargeCurve,
    hydropathyWindow: win,
    warnings,
    limitations,
    computedAt: new Date().toISOString(),
    engineVersion: 'helixhub-protein-core/1.4.0',
  };
}

/**
 * Scan sequence against built-in PROSITE consensus motifs and an optional safe custom regex.
 */
export function scanMotifs(sequence: string, customPattern?: string): { hits: MotifHit[]; error?: string } {
  const clean = sequence.toUpperCase().replace(/[^A-Z]/g, '');
  const hits: MotifHit[] = [];

  for (const motif of PROSITE_MOTIFS) {
    const rx = new RegExp(motif.regex, 'g');
    let match: RegExpExecArray | null;
    while ((match = rx.exec(clean)) !== null) {
      hits.push({
        motifId: motif.id,
        name: motif.name,
        prosite: motif.prosite,
        category: motif.category,
        description: motif.description,
        start: match.index + 1,
        end: match.index + match[0].length,
        matched: match[0],
      });
      if (match[0].length === 0) break;
      // Advance by 1 to capture overlapping motifs
      rx.lastIndex = match.index + 1;
    }
  }

  let customError: string | undefined;
  if (customPattern && customPattern.trim()) {
    const trimmed = customPattern.trim();
    if (trimmed.length > 64) {
      customError = 'Custom motif pattern must be 64 characters or fewer.';
    } else if (/(\([^)]*[+*][^)]*\))[+*]/.test(trimmed)) {
      customError = 'Nested quantifiers are disallowed to prevent slow regex evaluation.';
    } else {
      try {
        const rx = new RegExp(trimmed.toUpperCase(), 'g');
        let m: RegExpExecArray | null;
        let guard = 0;
        while ((m = rx.exec(clean)) !== null && guard < 200) {
          guard++;
          if (m[0].length === 0) break;
          hits.push({
            motifId: 'CUSTOM',
            name: 'Custom pattern',
            prosite: trimmed,
            category: 'Custom',
            description: 'User-defined regular expression motif scan.',
            start: m.index + 1,
            end: m.index + m[0].length,
            matched: m[0],
          });
          rx.lastIndex = m.index + 1;
        }
      } catch {
        customError = 'Invalid regular expression syntax in custom motif pattern.';
      }
    }
  }

  hits.sort((a, b) => a.start - b.start || a.motifId.localeCompare(b.motifId));
  return { hits, error: customError };
}

/**
 * Pairwise sequence alignment using Needleman-Wunsch (global) or Smith-Waterman (local)
 * with BLOSUM62 scoring and linear gap penalty (affine-safe interface).
 */
export function alignPairwise(
  seqA: string,
  seqB: string,
  options?: { mode?: 'global' | 'local'; gapOpen?: number; gapExtend?: number }
): AlignmentResult {
  const a = seqA.toUpperCase().replace(/[^A-Z]/g, '');
  const b = seqB.toUpperCase().replace(/[^A-Z]/g, '');
  const mode = options?.mode ?? 'global';
  const gapOpen = Math.abs(options?.gapOpen ?? 10);
  const gapExtend = Math.abs(options?.gapExtend ?? 1);

  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) {
    throw new Error('Both sequences must contain at least one residue for alignment.');
  }
  if (m * n > 400_000) {
    throw new Error('Pairwise alignment matrix exceeds interactive CPU cap (max ~630×630 residues).');
  }

  // Affine-gap Gotoh DP tables: M (match), D (delete from A / gap in B), I (insert / gap in A)
  const NEG_INF = -1e9;
  const cols = n + 1;
  const M = new Float32Array((m + 1) * cols);
  const D = new Float32Array((m + 1) * cols);
  const I = new Float32Array((m + 1) * cols);
  const traceM = new Uint8Array((m + 1) * cols); // 0=stop, 1=M, 2=D, 3=I
  const traceD = new Uint8Array((m + 1) * cols); // 1=open from M, 2=extend D
  const traceI = new Uint8Array((m + 1) * cols); // 1=open from M, 3=extend I

  M.fill(mode === 'local' ? 0 : NEG_INF);
  D.fill(NEG_INF);
  I.fill(NEG_INF);

  if (mode === 'global') {
    M[0] = 0;
    for (let i = 1; i <= m; i++) {
      D[i * cols] = -(gapOpen + (i - 1) * gapExtend);
      traceD[i * cols] = i === 1 ? 1 : 2;
    }
    for (let j = 1; j <= n; j++) {
      I[j] = -(gapOpen + (j - 1) * gapExtend);
      traceI[j] = j === 1 ? 1 : 3;
    }
  }

  let bestScore = mode === 'local' ? 0 : NEG_INF;
  let bestI = m;
  let bestJ = n;
  let bestState: 1 | 2 | 3 = 1;

  for (let i = 1; i <= m; i++) {
    const chA = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const idx = i * cols + j;
      const idxUp = (i - 1) * cols + j;
      const idxLeft = i * cols + (j - 1);
      const idxDiag = (i - 1) * cols + (j - 1);

      // Deletion (gap in B)
      const dOpen = M[idxUp] - gapOpen;
      const dExt = D[idxUp] - gapExtend;
      if (dOpen >= dExt) {
        D[idx] = mode === 'local' ? Math.max(0, dOpen) : dOpen;
        traceD[idx] = 1;
      } else {
        D[idx] = mode === 'local' ? Math.max(0, dExt) : dExt;
        traceD[idx] = 2;
      }

      // Insertion (gap in A)
      const iOpen = M[idxLeft] - gapOpen;
      const iExt = I[idxLeft] - gapExtend;
      if (iOpen >= iExt) {
        I[idx] = mode === 'local' ? Math.max(0, iOpen) : iOpen;
        traceI[idx] = 1;
      } else {
        I[idx] = mode === 'local' ? Math.max(0, iExt) : iExt;
        traceI[idx] = 3;
      }

      // Match/Mismatch
      const sub = blosum62Score(chA, b[j - 1]);
      let mVal = M[idxDiag] + sub;
      let mDir = 1;
      if (D[idxDiag] + sub > mVal) {
        mVal = D[idxDiag] + sub;
        mDir = 2;
      }
      if (I[idxDiag] + sub > mVal) {
        mVal = I[idxDiag] + sub;
        mDir = 3;
      }

      if (mode === 'local' && mVal <= 0) {
        M[idx] = 0;
        traceM[idx] = 0;
      } else {
        M[idx] = mVal;
        traceM[idx] = mDir;
      }

      if (mode === 'local' && M[idx] > bestScore) {
        bestScore = M[idx];
        bestI = i;
        bestJ = j;
        bestState = 1;
      }
    }
  }

  if (mode === 'global') {
    const last = m * cols + n;
    bestScore = M[last];
    bestState = 1;
    if (D[last] > bestScore) {
      bestScore = D[last];
      bestState = 2;
    }
    if (I[last] > bestScore) {
      bestScore = I[last];
      bestState = 3;
    }
  }

  // Traceback
  const revA: string[] = [];
  const revB: string[] = [];
  let ci = bestI;
  let cj = bestJ;
  let state: 1 | 2 | 3 = bestState;
  const endA = bestI;
  const endB = bestJ;

  while (ci > 0 || cj > 0) {
    const idx = ci * cols + cj;
    if (mode === 'local' && state === 1 && M[idx] === 0) break;

    if (state === 1) {
      if (ci === 0 || cj === 0) break;
      const dir = traceM[idx];
      if (mode === 'local' && dir === 0) break;
      revA.push(a[ci - 1]);
      revB.push(b[cj - 1]);
      ci--;
      cj--;
      state = (dir === 2 ? 2 : dir === 3 ? 3 : 1);
    } else if (state === 2) {
      if (ci === 0) break;
      const dir = traceD[idx];
      revA.push(a[ci - 1]);
      revB.push('-');
      ci--;
      state = dir === 2 ? 2 : 1;
    } else {
      if (cj === 0) break;
      const dir = traceI[idx];
      revA.push('-');
      revB.push(b[cj - 1]);
      cj--;
      state = dir === 3 ? 3 : 1;
    }
  }

  const alignedA = revA.reverse().join('');
  const alignedB = revB.reverse().join('');
  const startA = ci + 1;
  const startB = cj + 1;

  let identicalCount = 0;
  let similarCount = 0;
  let gapCount = 0;
  let midline = '';

  for (let k = 0; k < alignedA.length; k++) {
    const x = alignedA[k];
    const y = alignedB[k];
    if (x === '-' || y === '-') {
      gapCount++;
      midline += ' ';
    } else if (x === y) {
      identicalCount++;
      similarCount++;
      midline += '|';
    } else if (blosum62Score(x, y) > 0) {
      similarCount++;
      midline += ':';
    } else if (blosum62Score(x, y) === 0) {
      midline += '.';
    } else {
      midline += ' ';
    }
  }

  const alignedLength = alignedA.length;
  return {
    mode,
    matrix: 'BLOSUM62',
    gapOpen,
    gapExtend,
    score: bestScore,
    alignedA,
    alignedB,
    midline,
    alignedLength,
    identicalCount,
    similarCount,
    gapCount,
    percentIdentity: alignedLength > 0 ? (identicalCount / alignedLength) * 100 : 0,
    percentSimilarity: alignedLength > 0 ? (similarCount / alignedLength) * 100 : 0,
    startA,
    endA,
    startB,
    endB,
  };
}
