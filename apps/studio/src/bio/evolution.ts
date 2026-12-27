import { AA_SET, blosum62Score } from './constants';
import { alignPairwise, parseFasta, sha256Hex } from './protein';

export interface MsaColumnMetric {
  position: number; // 1-based alignment column
  consensus: string;
  gapFraction: number;
  entropyBits: number; // Shannon entropy (0 to log2(20) ≈ 4.322)
  conservation: number; // 1 - H/log2(20), weighted by non-gap occupancy
  dominantFraction: number;
  counts: Array<{ aa: string; count: number }>;
}

export interface PhyloNode {
  id: string;
  name: string;
  branchLength: number;
  children?: PhyloNode[];
  depth?: number;
  y?: number;
}

export interface EvolutionAnalysisResult {
  ids: string[];
  alignedSequences: string[];
  alignmentLength: number;
  autoAligned: boolean;
  consensus: string;
  meanIdentity: number;
  meanConservation: number;
  identityMatrix: number[][]; // 0..100
  similarityMatrix: number[][]; // 0..100
  distanceMatrix: number[][]; // Poisson-corrected evolutionary distance
  columns: MsaColumnMetric[];
  tree: PhyloNode | null;
  treeMethod: 'Neighbor-Joining' | 'UPGMA';
  sha256: string;
  limitations: string[];
}

const LOG2_20 = Math.log2(20);

/**
 * Progressive center-star alignment when unaligned sequences have differing lengths.
 */
function progressiveStarAlign(sequences: string[]): string[] {
  if (sequences.length <= 1) return sequences.slice();
  // Select longest sequence as center reference for deterministic behavior
  let centerIdx = 0;
  for (let i = 1; i < sequences.length; i++) {
    if (sequences[i].length > sequences[centerIdx].length) centerIdx = i;
  }
  const ref = sequences[centerIdx].replace(/[-\.]/g, '');

  const pairwise = sequences.map((seq, i) => {
    const clean = seq.replace(/[-\.]/g, '');
    if (i === centerIdx) {
      return { alignedA: ref, alignedB: ref };
    }
    const res = alignPairwise(ref, clean, { mode: 'global', gapOpen: 10, gapExtend: 1 });
    return { alignedA: res.alignedA, alignedB: res.alignedB };
  });

  // Track maximum gap insertions required before each ref residue (and after final residue)
  const maxGaps = new Array<number>(ref.length + 1).fill(0);
  const gapRuns = pairwise.map((p) => {
    const runs = new Array<number>(ref.length + 1).fill(0);
    let refPos = 0;
    for (let k = 0; k < p.alignedA.length; k++) {
      if (p.alignedA[k] === '-') {
        runs[refPos]++;
      } else {
        refPos++;
      }
    }
    for (let pos = 0; pos <= ref.length; pos++) {
      if (runs[pos] > maxGaps[pos]) maxGaps[pos] = runs[pos];
    }
    return runs;
  });

  return pairwise.map((p, sIdx) => {
    const out: string[] = [];
    let k = 0;
    for (let pos = 0; pos <= ref.length; pos++) {
      const myGaps = gapRuns[sIdx][pos];
      for (let g = 0; g < myGaps; g++) {
        out.push(p.alignedB[k++] ?? '-');
      }
      for (let pad = myGaps; pad < maxGaps[pos]; pad++) {
        out.push('-');
      }
      if (pos < ref.length) {
        out.push(p.alignedB[k++] ?? '-');
      }
    }
    return out.join('');
  });
}

function buildUPGMA(names: string[], dist: number[][]): PhyloNode {
  interface Cluster {
    node: PhyloNode;
    size: number;
    height: number;
    d: number[];
  }
  const clusters: Cluster[] = names.map((name, i) => ({
    node: { id: `leaf_${i}`, name, branchLength: 0 },
    size: 1,
    height: 0,
    d: dist[i].slice(),
  }));

  let nextId = 0;
  while (clusters.length > 1) {
    let minD = Infinity;
    let bi = 0;
    let bj = 1;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        if (clusters[i].d[j] < minD) {
          minD = clusters[i].d[j];
          bi = i;
          bj = j;
        }
      }
    }
    const a = clusters[bi];
    const b = clusters[bj];
    const newHeight = Math.max(0, minD / 2);
    a.node.branchLength = Math.max(0.0005, newHeight - a.height);
    b.node.branchLength = Math.max(0.0005, newHeight - b.height);

    const newSize = a.size + b.size;
    const newNode: PhyloNode = {
      id: `node_${nextId++}`,
      name: '',
      branchLength: 0,
      children: [a.node, b.node],
    };

    const newDist: number[] = [];
    const remaining: Cluster[] = [];
    for (let k = 0; k < clusters.length; k++) {
      if (k === bi || k === bj) continue;
      const distVal = (a.d[k] * a.size + b.d[k] * b.size) / newSize;
      newDist.push(distVal);
      remaining.push(clusters[k]);
    }

    for (let k = 0; k < remaining.length; k++) {
      const updatedD: number[] = [];
      for (let r = 0; r < clusters.length; r++) {
        if (r !== bi && r !== bj) updatedD.push(remaining[k].d[r]);
      }
      updatedD.push(newDist[k]);
      remaining[k].d = updatedD;
    }

    newDist.push(0);
    remaining.push({ node: newNode, size: newSize, height: newHeight, d: newDist });
    clusters.length = 0;
    clusters.push(...remaining);
  }
  return clusters[0].node;
}

/**
 * Classic Saitou & Nei (1987) Neighbor-Joining tree construction (rooted at final midpoint pair).
 */
function buildNeighborJoining(names: string[], dist: number[][]): PhyloNode {
  const nInit = names.length;
  if (nInit <= 2) return buildUPGMA(names, dist);

  let nodes: PhyloNode[] = names.map((name, i) => ({
    id: `leaf_${i}`,
    name,
    branchLength: 0,
  }));
  let D = dist.map((row) => row.slice());
  let nextId = 0;

  while (nodes.length > 2) {
    const r = nodes.length;
    const rowSum = D.map((row) => row.reduce((acc, v) => acc + v, 0));

    let minQ = Infinity;
    let bi = 0;
    let bj = 1;
    for (let i = 0; i < r; i++) {
      for (let j = i + 1; j < r; j++) {
        const q = (r - 2) * D[i][j] - rowSum[i] - rowSum[j];
        if (q < minQ) {
          minQ = q;
          bi = i;
          bj = j;
        }
      }
    }

    const dij = D[bi][bj];
    const limbA = Math.max(0.0005, 0.5 * dij + (rowSum[bi] - rowSum[bj]) / (2 * (r - 2)));
    const limbB = Math.max(0.0005, dij - limbA);
    nodes[bi].branchLength = limbA;
    nodes[bj].branchLength = limbB;

    const merged: PhyloNode = {
      id: `nj_${nextId++}`,
      name: '',
      branchLength: 0,
      children: [nodes[bi], nodes[bj]],
    };

    const nextNodes: PhyloNode[] = [];
    const keepIdx: number[] = [];
    for (let k = 0; k < r; k++) {
      if (k === bi || k === bj) continue;
      nextNodes.push(nodes[k]);
      keepIdx.push(k);
    }
    const m = keepIdx.length;
    const nextD: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let a = 0; a < m; a++) {
      for (let b = a + 1; b < m; b++) {
        nextD[a][b] = nextD[b][a] = D[keepIdx[a]][keepIdx[b]];
      }
      const distNew = Math.max(0, 0.5 * (D[bi][keepIdx[a]] + D[bj][keepIdx[a]] - dij));
      nextD[a][m] = nextD[m][a] = distNew;
    }

    nextNodes.push(merged);
    nodes = nextNodes;
    D = nextD;
  }

  const finalD = Math.max(0.001, D[0][1]);
  nodes[0].branchLength = finalD / 2;
  nodes[1].branchLength = finalD / 2;
  return {
    id: 'root',
    name: '',
    branchLength: 0,
    children: [nodes[0], nodes[1]],
  };
}

/**
 * Analyze a multi-FASTA protein set: align if needed, compute conservation, entropy,
 * pairwise identity/similarity, Poisson distance, and phylogenetic tree.
 */
export function analyzeEvolution(
  multiFastaText: string,
  treeMethod: 'Neighbor-Joining' | 'UPGMA' = 'Neighbor-Joining'
): EvolutionAnalysisResult {
  const records = parseFasta(multiFastaText);
  if (records.length < 2) {
    throw new Error('Provide at least 2 FASTA sequences to perform evolutionary analysis.');
  }
  if (records.length > 24) {
    throw new Error('Interactive CPU MSA supports up to 24 sequences per alignment.');
  }

  const ids = records.map((r, i) => r.id || `seq_${i + 1}`);
  const lengths = new Set(records.map((r) => r.sequence.length));
  let alignedSequences: string[];
  let autoAligned = false;

  if (lengths.size === 1) {
    alignedSequences = records.map((r) => r.sequence.toUpperCase());
  } else {
    autoAligned = true;
    alignedSequences = progressiveStarAlign(records.map((r) => r.sequence.toUpperCase()));
  }

  const alnLen = alignedSequences[0].length;
  const n = alignedSequences.length;

  // Per-column Shannon entropy & conservation
  const columns: MsaColumnMetric[] = [];
  let consensus = '';
  let conservationSum = 0;

  for (let col = 0; col < alnLen; col++) {
    const countMap = new Map<string, number>();
    let gaps = 0;
    let nonGap = 0;

    for (let s = 0; s < n; s++) {
      const ch = alignedSequences[s][col] ?? '-';
      if (ch === '-' || ch === '.') {
        gaps++;
      } else if (AA_SET.has(ch)) {
        nonGap++;
        countMap.set(ch, (countMap.get(ch) ?? 0) + 1);
      } else {
        nonGap++;
      }
    }

    const sortedCounts = Array.from(countMap.entries())
      .map(([aa, count]) => ({ aa, count }))
      .sort((a, b) => b.count - a.count || a.aa.localeCompare(b.aa));

    let entropy = 0;
    if (nonGap > 0) {
      for (const entry of sortedCounts) {
        const p = entry.count / nonGap;
        entropy -= p * Math.log2(p);
      }
    }

    const gapFraction = gaps / n;
    const rawCons = nonGap > 0 ? Math.max(0, 1 - entropy / LOG2_20) : 0;
    const weightedCons = rawCons * (1 - gapFraction);
    conservationSum += weightedCons;

    const top = sortedCounts[0];
    const domFrac = top && nonGap > 0 ? top.count / nonGap : 0;
    consensus += top && domFrac >= 0.5 && gapFraction < 0.5 ? top.aa : top && gapFraction < 0.5 ? top.aa.toLowerCase() : '-';

    columns.push({
      position: col + 1,
      consensus: top ? top.aa : '-',
      gapFraction,
      entropyBits: entropy,
      conservation: weightedCons,
      dominantFraction: domFrac,
      counts: sortedCounts,
    });
  }

  // Pairwise identity, BLOSUM62 similarity, and Poisson distance
  const identityMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(100));
  const similarityMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(100));
  const distanceMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));

  let idPairSum = 0;
  let pairCount = 0;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let compared = 0;
      let identical = 0;
      let similar = 0;
      for (let col = 0; col < alnLen; col++) {
        const a = alignedSequences[i][col];
        const b = alignedSequences[j][col];
        if (a === '-' && b === '-') continue;
        if (a === '-' || b === '-') continue;
        compared++;
        if (a === b) {
          identical++;
          similar++;
        } else if (blosum62Score(a, b) > 0) {
          similar++;
        }
      }
      const pctId = compared > 0 ? (identical / compared) * 100 : 0;
      const pctSim = compared > 0 ? (similar / compared) * 100 : 0;
      const pDiff = Math.min(0.85, Math.max(0, 1 - pctId / 100));
      // Poisson correction d = -ln(1 - p), capped when saturated
      const dist = pDiff === 0 ? 0 : -Math.log(1 - pDiff);

      identityMatrix[i][j] = identityMatrix[j][i] = pctId;
      similarityMatrix[i][j] = similarityMatrix[j][i] = pctSim;
      distanceMatrix[i][j] = distanceMatrix[j][i] = dist;

      idPairSum += pctId;
      pairCount++;
    }
  }

  const tree =
    n >= 2
      ? treeMethod === 'Neighbor-Joining'
        ? buildNeighborJoining(ids, distanceMatrix)
        : buildUPGMA(ids, distanceMatrix)
      : null;

  return {
    ids,
    alignedSequences,
    alignmentLength: alnLen,
    autoAligned,
    consensus,
    meanIdentity: pairCount > 0 ? idPairSum / pairCount : 100,
    meanConservation: alnLen > 0 ? conservationSum / alnLen : 0,
    identityMatrix,
    similarityMatrix,
    distanceMatrix,
    columns,
    tree,
    treeMethod,
    sha256: sha256Hex(alignedSequences.join('\n')),
    limitations: [
      autoAligned
        ? 'Unaligned input was aligned using a deterministic progressive center-star Needleman-Wunsch pass (BLOSUM62). For distant homologs, use MAFFT or Clustal Omega.'
        : 'Input sequences shared identical length and were analyzed directly as a pre-aligned matrix without re-alignment.',
      'Tree branch lengths use Poisson-corrected pairwise p-distance without bootstrap resampling or maximum-likelihood substitution modeling.',
      'High Shannon conservation reflects both true evolutionary constraint and narrow sequence sampling depth.',
    ],
  };
}
