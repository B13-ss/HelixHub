import {
  AA_MASS_AVERAGE,
  AA_NAMES,
  AA_SET,
  AminoAcid,
  blosum62Score,
  granthamDistance,
  KYTE_DOOLITTLE,
  PkaScaleName,
} from './constants';
import { analyzeProteinSequence, MotifHit, ProteinProfile, scanMotifs } from './protein';

export interface ParsedMutation {
  raw: string;
  wt: AminoAcid;
  position: number; // 1-based
  mut: AminoAcid;
  label: string;
}

export interface MutationDetail {
  mutation: ParsedMutation;
  blosum62: number;
  grantham: number;
  granthamClass: 'Conservative' | 'Moderately conservative' | 'Moderately radical' | 'Radical';
  deltaHydropathy: number;
  deltaMassDa: number;
  deltaChargeApprox: number;
  contextWindowWT: string;
  contextWindowMut: string;
  structuralFlags: string[];
  motifsLost: MotifHit[];
  motifsGained: MotifHit[];
  heuristicTier: 'Low physicochemical shift' | 'Moderate physicochemical shift' | 'Substantial physicochemical shift';
}

export interface MutationAnalysisResult {
  referenceSequence: string;
  mutantSequence: string;
  referenceProfile: ProteinProfile;
  mutantProfile: ProteinProfile;
  mutations: MutationDetail[];
  combinedDeltaMW: number;
  combinedDeltaPI: number;
  combinedDeltaCharge: number;
  combinedDeltaGravy: number;
  combinedDeltaInstability: number;
  totalMotifsLost: MotifHit[];
  totalMotifsGained: MotifHit[];
  caveat: string;
}

const APPROX_CHARGE_74: Record<AminoAcid, number> = {
  A: 0, R: 1, N: 0, D: -1, C: 0, Q: 0, E: -1, G: 0, H: 0.1, I: 0,
  L: 0, K: 1, M: 0, F: 0, P: 0, S: 0, T: 0, W: 0, Y: 0, V: 0,
};

function classifyGrantham(score: number): MutationDetail['granthamClass'] {
  if (score <= 50) return 'Conservative';
  if (score <= 100) return 'Moderately conservative';
  if (score <= 150) return 'Moderately radical';
  return 'Radical';
}

/**
 * Parse single or multi-mutation notations (e.g. "K48R, p.D52N; E64Q").
 * Strictly validates wild-type residues against referenceSequence.
 */
export function parseAndValidateMutations(
  rawInput: string,
  referenceSequence: string
): { mutations: ParsedMutation[]; errors: string[] } {
  const ref = referenceSequence.toUpperCase();
  const tokens = rawInput
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      mutations: [],
      errors: ['Enter one or more point mutations (e.g., K48R or D52N, E64Q).'],
    };
  }

  const mutations: ParsedMutation[] = [];
  const errors: string[] = [];
  const seenPositions = new Map<number, string>();

  for (const tok of tokens) {
    const cleaned = tok.replace(/^p\./i, '');
    const m = cleaned.match(/^([A-Z])(\d+)([A-Z])$/i);
    if (!m) {
      errors.push(`Invalid mutation notation '${tok}'. Expected format like K48R or p.K48R.`);
      continue;
    }
    const wt = m[1].toUpperCase();
    const position = Number.parseInt(m[2], 10);
    const mut = m[3].toUpperCase();

    if (!AA_SET.has(wt) || !AA_SET.has(mut)) {
      errors.push(`Mutation '${tok}' uses a non-standard amino acid code.`);
      continue;
    }
    if (position < 1 || position > ref.length) {
      errors.push(`Position ${position} in '${tok}' is out of bounds for reference length ${ref.length}.`);
      continue;
    }
    if (ref[position - 1] !== wt) {
      errors.push(
        `Reference mismatch for '${tok}': expected '${ref[position - 1]}' at position ${position}, found '${wt}'.`
      );
      continue;
    }
    if (wt === mut) {
      errors.push(`Synonymous substitution '${tok}' (${wt}→${mut}) makes no amino acid change.`);
      continue;
    }
    if (seenPositions.has(position)) {
      errors.push(
        `Duplicate position ${position}: both '${seenPositions.get(position)}' and '${tok}' target the same residue.`
      );
      continue;
    }

    seenPositions.set(position, `${wt}${position}${mut}`);
    mutations.push({
      raw: tok,
      wt: wt as AminoAcid,
      position,
      mut: mut as AminoAcid,
      label: `${wt}${position}${mut}`,
    });
  }

  return { mutations, errors };
}

function diffMotifs(before: MotifHit[], after: MotifHit[]) {
  const key = (h: MotifHit) => `${h.motifId}:${h.start}:${h.end}:${h.matched}`;
  const afterKeys = new Set(after.map(key));
  const beforeKeys = new Set(before.map(key));
  return {
    lost: before.filter((h) => !afterKeys.has(key(h))),
    gained: after.filter((h) => !beforeKeys.has(key(h))),
  };
}

export function analyzeMutations(
  referenceSequence: string,
  rawMutations: string,
  options?: { pkaScale?: PkaScaleName; pH?: number }
): MutationAnalysisResult {
  const ref = referenceSequence.toUpperCase().replace(/[^A-Z]/g, '');
  const parsed = parseAndValidateMutations(rawMutations, ref);
  if (parsed.errors.length > 0) {
    throw new Error(parsed.errors.join(' '));
  }

  const refProfile = analyzeProteinSequence(ref, options);
  const refMotifs = scanMotifs(ref).hits;

  const chars = ref.split('');
  const details: MutationDetail[] = [];

  for (const mut of parsed.mutations) {
    const singleChars = ref.split('');
    singleChars[mut.position - 1] = mut.mut;
    const singleSeq = singleChars.join('');
    chars[mut.position - 1] = mut.mut;

    const singleMotifs = scanMotifs(singleSeq).hits;
    const mDiff = diffMotifs(refMotifs, singleMotifs);

    const b62 = blosum62Score(mut.wt, mut.mut);
    const gran = granthamDistance(mut.wt, mut.mut);
    const dHyd = KYTE_DOOLITTLE[mut.mut] - KYTE_DOOLITTLE[mut.wt];
    const dMass = AA_MASS_AVERAGE[mut.mut] - AA_MASS_AVERAGE[mut.wt];
    const dChg = APPROX_CHARGE_74[mut.mut] - APPROX_CHARGE_74[mut.wt];

    const flags: string[] = [];
    if (mut.mut === 'P') flags.push('Introduces Proline (potential helix breaker / backbone rigidity)');
    if (mut.wt === 'P') flags.push('Removes Proline (increases local backbone flexibility)');
    if (mut.mut === 'G') flags.push('Introduces Glycine (increases conformational entropy)');
    if (mut.wt === 'G') flags.push('Removes Glycine (potential steric clash in tight turn)');
    if (mut.wt === 'C') flags.push('Removes Cysteine (may disrupt disulfide bridge or metal coordination)');
    if (mut.mut === 'C') flags.push('Introduces Cysteine (potential aberrant disulfide or oxidation site)');
    if (Math.abs(dChg) >= 1.5) flags.push('Charge reversal (strong electrostatic perturbation possible)');
    else if (Math.abs(dChg) >= 0.9) flags.push('Net formal charge change near pH 7.4');
    if (AA_NAMES[mut.wt].category === 'hydrophobic' && (AA_NAMES[mut.mut].category === 'positive' || AA_NAMES[mut.mut].category === 'negative')) {
      flags.push('Hydrophobic-to-charged switch (destabilizing if buried in core)');
    }

    const startW = Math.max(0, mut.position - 6);
    const endW = Math.min(ref.length, mut.position + 5);
    const ctxWT = ref.slice(startW, endW);
    const ctxMut = singleSeq.slice(startW, endW);

    let tier: MutationDetail['heuristicTier'] = 'Low physicochemical shift';
    if (b62 <= -2 || gran >= 100 || flags.some((f) => f.includes('Proline') || f.includes('reversal') || f.includes('Cysteine'))) {
      tier = 'Substantial physicochemical shift';
    } else if (b62 < 0 || gran > 50 || Math.abs(dHyd) >= 2.0 || mDiff.lost.length > 0 || mDiff.gained.length > 0) {
      tier = 'Moderate physicochemical shift';
    }

    details.push({
      mutation: mut,
      blosum62: b62,
      grantham: gran,
      granthamClass: classifyGrantham(gran),
      deltaHydropathy: dHyd,
      deltaMassDa: dMass,
      deltaChargeApprox: dChg,
      contextWindowWT: ctxWT,
      contextWindowMut: ctxMut,
      structuralFlags: flags,
      motifsLost: mDiff.lost,
      motifsGained: mDiff.gained,
      heuristicTier: tier,
    });
  }

  const mutantSequence = chars.join('');
  const mutProfile = analyzeProteinSequence(mutantSequence, options);
  const mutMotifs = scanMotifs(mutantSequence).hits;
  const totalDiff = diffMotifs(refMotifs, mutMotifs);

  return {
    referenceSequence: ref,
    mutantSequence,
    referenceProfile: refProfile,
    mutantProfile: mutProfile,
    mutations: details,
    combinedDeltaMW: mutProfile.molecularWeightAvgDa - refProfile.molecularWeightAvgDa,
    combinedDeltaPI: mutProfile.isoelectricPoint - refProfile.isoelectricPoint,
    combinedDeltaCharge: mutProfile.netChargeAtPH - refProfile.netChargeAtPH,
    combinedDeltaGravy: mutProfile.gravy - refProfile.gravy,
    combinedDeltaInstability: mutProfile.instabilityIndex - refProfile.instabilityIndex,
    totalMotifsLost: totalDiff.lost,
    totalMotifsGained: totalDiff.gained,
    caveat:
      'These are deterministic substitution-matrix (BLOSUM62) and physicochemical metrics (Grantham 1974). They do NOT replace deep-learning protein language model zero-shot scores (e.g., ESM-2 / ESMC log-likelihood ratios, which require local PyTorch model weights) or experimentally measured pathogenicity/DMS fitness data.',
  };
}
