import { THREE_TO_ONE } from './constants';
import { sha256Hex } from './protein';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AtomRecord {
  serial: number;
  name: string;
  resName: string;
  oneLetter: string;
  chainId: string;
  resSeq: number;
  x: number;
  y: number;
  z: number;
  bFactor: number;
  element: string;
  isHet: boolean;
}

export type SecondaryStructure = 'helix' | 'sheet' | 'coil';

export interface ResidueNode {
  index: number; // 0-based within chain list
  chainId: string;
  resSeq: number;
  resName: string;
  oneLetter: string;
  ca: Vec3;
  n?: Vec3;
  c?: Vec3;
  o?: Vec3;
  bFactor: number;
  ss: SecondaryStructure;
  phi: number | null; // degrees (-180..180)
  psi: number | null; // degrees (-180..180)
}

export interface ChainSummary {
  chainId: string;
  residueCount: number;
  sequence: string;
  atomCount: number;
  helixCount: number;
  sheetCount: number;
  coilCount: number;
  meanBFactor: number;
  radiusOfGyration: number;
}

export interface ParsedStructure {
  format: 'PDB' | 'mmCIF';
  title: string;
  pdbId?: string;
  method?: string;
  resolution?: number;
  ssSource: 'PDB HELIX/SHEET records' | 'Cα distance/dihedral geometric estimate';
  atoms: AtomRecord[];
  residues: ResidueNode[];
  chains: ChainSummary[];
  disulfides: Array<{ chainA: string; resA: number; chainB: string; resB: number; distance: number }>;
  centerOfMass: Vec3;
  radiusOfGyration: number;
  minBFactor: number;
  maxBFactor: number;
  meanBFactor: number;
  sha256: string;
  warnings: string[];
  limitations: string[];
}

export interface ContactMapData {
  residues: ResidueNode[];
  distances: number[][]; // Å
  cutoff: number;
  contactCount: number;
}

export interface RmsdResult {
  alignedPairs: number;
  rmsd: number;
  maxDeviation: number;
  perResidueDev: Array<{ index: number; labelA: string; labelB: string; distance: number }>;
  transformedTargetCoords: Vec3[];
}

function dist(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function norm(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

function dihedralDeg(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3): number | null {
  const b1 = sub(p1, p0);
  const b2 = sub(p2, p1);
  const b3 = sub(p3, p2);
  const n1 = cross(b1, b2);
  const n2 = cross(b2, b3);
  const b2Len = norm(b2);
  if (b2Len < 1e-6 || norm(n1) < 1e-6 || norm(n2) < 1e-6) return null;
  const m1 = cross(n1, { x: b2.x / b2Len, y: b2.y / b2Len, z: b2.z / b2Len });
  const x = dot(n1, n2);
  const y = dot(m1, n2);
  return Math.atan2(y, x) * (180 / Math.PI);
}

function buildResiduesAndSummary(
  format: 'PDB' | 'mmCIF',
  rawText: string,
  title: string,
  pdbId: string | undefined,
  method: string | undefined,
  resolution: number | undefined,
  atoms: AtomRecord[],
  helixRanges: Array<{ chainId: string; start: number; end: number }>,
  sheetRanges: Array<{ chainId: string; start: number; end: number }>,
  warnings: string[]
): ParsedStructure {
  const resMap = new Map<string, ResidueNode>();
  const chainOrder: string[] = [];
  const chainAtomCounts = new Map<string, number>();

  for (const atom of atoms) {
    if (atom.isHet) continue;
    chainAtomCounts.set(atom.chainId, (chainAtomCounts.get(atom.chainId) ?? 0) + 1);
    if (!chainOrder.includes(atom.chainId)) chainOrder.push(atom.chainId);

    const key = `${atom.chainId}:${atom.resSeq}:${atom.resName}`;
    let node = resMap.get(key);
    if (!node) {
      node = {
        index: resMap.size,
        chainId: atom.chainId,
        resSeq: atom.resSeq,
        resName: atom.resName,
        oneLetter: atom.oneLetter,
        ca: { x: atom.x, y: atom.y, z: atom.z },
        bFactor: atom.bFactor,
        ss: 'coil',
        phi: null,
        psi: null,
      };
      resMap.set(key, node);
    }
    if (atom.name === 'CA') {
      node.ca = { x: atom.x, y: atom.y, z: atom.z };
      node.bFactor = atom.bFactor;
    } else if (atom.name === 'N') {
      node.n = { x: atom.x, y: atom.y, z: atom.z };
    } else if (atom.name === 'C') {
      node.c = { x: atom.x, y: atom.y, z: atom.z };
    } else if (atom.name === 'O') {
      node.o = { x: atom.x, y: atom.y, z: atom.z };
    }
  }

  const residues = Array.from(resMap.values());
  residues.forEach((r, i) => { r.index = i; });

  if (residues.length === 0) {
    throw new Error(`No standard polymer protein residues found in ${format} input.`);
  }

  // Compute Ramachandran phi / psi angles within each chain
  for (let i = 0; i < residues.length; i++) {
    const prev = residues[i - 1];
    const curr = residues[i];
    const next = residues[i + 1];
    if (prev && prev.chainId === curr.chainId && prev.c && curr.n && curr.c && Math.abs(curr.resSeq - prev.resSeq) <= 1) {
      curr.phi = dihedralDeg(prev.c, curr.n, curr.ca, curr.c);
    }
    if (next && next.chainId === curr.chainId && curr.n && curr.c && next.n && Math.abs(next.resSeq - curr.resSeq) <= 1) {
      curr.psi = dihedralDeg(curr.n, curr.ca, curr.c, next.n);
    }
  }

  // Secondary structure assignment
  let ssSource: ParsedStructure['ssSource'] = 'Cα distance/dihedral geometric estimate';
  if (helixRanges.length > 0 || sheetRanges.length > 0) {
    ssSource = 'PDB HELIX/SHEET records';
    for (const r of residues) {
      if (helixRanges.some((h) => h.chainId === r.chainId && r.resSeq >= h.start && r.resSeq <= h.end)) {
        r.ss = 'helix';
      } else if (sheetRanges.some((s) => s.chainId === r.chainId && r.resSeq >= s.start && r.resSeq <= s.end)) {
        r.ss = 'sheet';
      }
    }
  } else {
    // Transparent geometric heuristic using phi/psi angles when available, else i..i+3 Cα distance
    for (let i = 0; i < residues.length; i++) {
      const r = residues[i];
      if (r.phi !== null && r.psi !== null) {
        if (r.phi >= -95 && r.phi <= -35 && r.psi >= -70 && r.psi <= -15) {
          r.ss = 'helix';
        } else if (r.phi >= -170 && r.phi <= -75 && (r.psi >= 85 || r.psi <= -150)) {
          r.ss = 'sheet';
        } else {
          r.ss = 'coil';
        }
      } else if (i + 3 < residues.length && residues[i + 3].chainId === r.chainId) {
        const d14 = dist(r.ca, residues[i + 3].ca);
        if (d14 >= 4.7 && d14 <= 6.2) r.ss = 'helix';
        else if (d14 >= 8.5 && d14 <= 11.2) r.ss = 'sheet';
      }
    }
  }

  // Detect potential disulfide bonds from SG-SG distance <= 2.3 Å
  const sgAtoms = atoms.filter((a) => !a.isHet && a.resName === 'CYS' && a.name === 'SG');
  const disulfides: ParsedStructure['disulfides'] = [];
  for (let i = 0; i < sgAtoms.length; i++) {
    for (let j = i + 1; j < sgAtoms.length; j++) {
      const d = dist(sgAtoms[i], sgAtoms[j]);
      if (d <= 2.35) {
        disulfides.push({
          chainA: sgAtoms[i].chainId,
          resA: sgAtoms[i].resSeq,
          chainB: sgAtoms[j].chainId,
          resB: sgAtoms[j].resSeq,
          distance: d,
        });
      }
    }
  }

  // Center of mass, Rg, B-factors
  let cx = 0, cy = 0, cz = 0;
  let bMin = Infinity, bMax = -Infinity, bSum = 0;
  for (const r of residues) {
    cx += r.ca.x; cy += r.ca.y; cz += r.ca.z;
    if (r.bFactor < bMin) bMin = r.bFactor;
    if (r.bFactor > bMax) bMax = r.bFactor;
    bSum += r.bFactor;
  }
  const com: Vec3 = { x: cx / residues.length, y: cy / residues.length, z: cz / residues.length };
  let rgSq = 0;
  for (const r of residues) {
    const dx = r.ca.x - com.x;
    const dy = r.ca.y - com.y;
    const dz = r.ca.z - com.z;
    rgSq += dx * dx + dy * dy + dz * dz;
  }
  const radiusOfGyration = Math.sqrt(rgSq / residues.length);

  const chains: ChainSummary[] = chainOrder.map((cid) => {
    const cr = residues.filter((r) => r.chainId === cid);
    const ccx = cr.reduce((a, r) => a + r.ca.x, 0) / cr.length;
    const ccy = cr.reduce((a, r) => a + r.ca.y, 0) / cr.length;
    const ccz = cr.reduce((a, r) => a + r.ca.z, 0) / cr.length;
    const cRg = Math.sqrt(
      cr.reduce((a, r) => a + (r.ca.x - ccx) ** 2 + (r.ca.y - ccy) ** 2 + (r.ca.z - ccz) ** 2, 0) / cr.length
    );
    return {
      chainId: cid,
      residueCount: cr.length,
      sequence: cr.map((r) => r.oneLetter).join(''),
      atomCount: chainAtomCounts.get(cid) ?? 0,
      helixCount: cr.filter((r) => r.ss === 'helix').length,
      sheetCount: cr.filter((r) => r.ss === 'sheet').length,
      coilCount: cr.filter((r) => r.ss === 'coil').length,
      meanBFactor: cr.reduce((a, r) => a + r.bFactor, 0) / cr.length,
      radiusOfGyration: cRg,
    };
  });

  return {
    format,
    title: title || pdbId || 'Untitled structure',
    pdbId,
    method,
    resolution,
    ssSource,
    atoms,
    residues,
    chains,
    disulfides,
    centerOfMass: com,
    radiusOfGyration,
    minBFactor: Number.isFinite(bMin) ? bMin : 0,
    maxBFactor: Number.isFinite(bMax) ? bMax : 0,
    meanBFactor: bSum / residues.length,
    sha256: sha256Hex(rawText),
    warnings,
    limitations: [
      ssSource === 'Cα distance/dihedral geometric estimate'
        ? 'Secondary structure labels were inferred geometrically from backbone φ/ψ angles or Cα(i, i+3) distances rather than DSSP hydrogen-bonding.'
        : 'Secondary structure labels were read directly from deposited PDB HELIX/SHEET header records.',
      'Interactive 3D viewer displays backbone ribbon/trace and residue Cα spheres without full solvent, hydrogen, or rotamer packing simulation.',
      'B-factor column values represent crystallographic Debye-Waller factors (Å²) in experimental PDB files or pLDDT confidence (0–100) in predicted models.',
    ],
  };
}

/**
 * Parse PDB format file content (supports multi-model by reading MODEL 1).
 */
export function parsePdb(text: string): ParsedStructure {
  const lines = text.split(/\r?\n/);
  const atoms: AtomRecord[] = [];
  const helixRanges: Array<{ chainId: string; start: number; end: number }> = [];
  const sheetRanges: Array<{ chainId: string; start: number; end: number }> = [];
  const warnings: string[] = [];

  let title = '';
  let pdbId: string | undefined;
  let method: string | undefined;
  let resolution: number | undefined;
  let inFirstModel = true;
  let sawModel = false;

  for (const line of lines) {
    const rec = line.slice(0, 6).trim();
    if (rec === 'HEADER') {
      const id = line.slice(62, 66).trim();
      if (id) pdbId = id;
      if (!title) title = line.slice(10, 50).trim();
    } else if (rec === 'TITLE') {
      const chunk = line.slice(10).trim();
      title = title && !title.startsWith(chunk) && lines.some((l) => l.startsWith('TITLE'))
        ? (title === line.slice(10, 50).trim() ? chunk : `${title} ${chunk}`)
        : chunk;
    } else if (rec === 'EXPDTA') {
      method = line.slice(10).trim();
    } else if (rec === 'REMARK' && line.slice(7, 10).trim() === '2' && line.includes('RESOLUTION.')) {
      const m = line.match(/RESOLUTION\.\s+([\d.]+)/);
      if (m) resolution = Number.parseFloat(m[1]);
    } else if (rec === 'HELIX') {
      const chainId = line.slice(19, 20).trim() || 'A';
      const start = Number.parseInt(line.slice(21, 25).trim(), 10);
      const end = Number.parseInt(line.slice(33, 37).trim(), 10);
      if (Number.isFinite(start) && Number.isFinite(end)) helixRanges.push({ chainId, start, end });
    } else if (rec === 'SHEET') {
      const chainId = line.slice(21, 22).trim() || 'A';
      const start = Number.parseInt(line.slice(22, 26).trim(), 10);
      const end = Number.parseInt(line.slice(33, 37).trim(), 10);
      if (Number.isFinite(start) && Number.isFinite(end)) sheetRanges.push({ chainId, start, end });
    } else if (rec === 'MODEL') {
      if (sawModel) {
        inFirstModel = false;
        warnings.push('Multi-model PDB detected; only MODEL 1 was loaded for single-conformer analysis.');
        break;
      }
      sawModel = true;
    } else if (inFirstModel && (rec === 'ATOM' || rec === 'HETATM')) {
      const altLoc = line.slice(16, 17).trim();
      if (altLoc && altLoc !== 'A' && altLoc !== '1') continue;
      const serial = Number.parseInt(line.slice(6, 11).trim(), 10) || atoms.length + 1;
      const name = line.slice(12, 16).trim();
      const resName = line.slice(17, 20).trim().toUpperCase();
      const chainId = line.slice(21, 22).trim() || 'A';
      const resSeq = Number.parseInt(line.slice(22, 26).trim(), 10) || 0;
      const x = Number.parseFloat(line.slice(30, 38).trim());
      const y = Number.parseFloat(line.slice(38, 46).trim());
      const z = Number.parseFloat(line.slice(46, 54).trim());
      const bFactor = Number.parseFloat(line.slice(60, 66).trim()) || 0;
      const element = line.slice(76, 78).trim() || name[0] || 'C';
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      atoms.push({
        serial,
        name,
        resName,
        oneLetter: THREE_TO_ONE[resName] ?? 'X',
        chainId,
        resSeq,
        x,
        y,
        z,
        bFactor,
        element,
        isHet: rec === 'HETATM',
      });
    }
  }

  return buildResiduesAndSummary('PDB', text, title, pdbId, method, resolution, atoms, helixRanges, sheetRanges, warnings);
}

/**
 * Parse mmCIF _atom_site loop records.
 */
export function parseMmCif(text: string): ParsedStructure {
  const lines = text.split(/\r?\n/);
  const warnings: string[] = [];
  let title = '';
  let pdbId: string | undefined;
  let method: string | undefined;
  let resolution: number | undefined;

  for (const line of lines) {
    if (line.startsWith('_entry.id')) pdbId = line.split(/\s+/)[1]?.replace(/['"]/g, '');
    else if (line.startsWith('_struct.title')) title = line.replace(/^_struct\.title\s+/, '').replace(/['"]/g, '').trim();
    else if (line.startsWith('_exptl.method')) method = line.replace(/^_exptl\.method\s+/, '').replace(/['"]/g, '').trim();
    else if (line.startsWith('_refine.ls_d_res_high')) {
      const val = Number.parseFloat(line.split(/\s+/)[1] ?? '');
      if (Number.isFinite(val)) resolution = val;
    }
  }

  const colNames: string[] = [];
  const atoms: AtomRecord[] = [];
  let inAtomLoop = false;
  let readingCols = false;
  let modelNumCol = -1;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith('#')) {
      if (inAtomLoop && !readingCols) break;
      continue;
    }
    if (t === 'loop_') {
      colNames.length = 0;
      inAtomLoop = false;
      readingCols = true;
      continue;
    }
    if (readingCols && t.startsWith('_atom_site.')) {
      inAtomLoop = true;
      colNames.push(t);
      continue;
    }
    if (readingCols && t.startsWith('_')) {
      readingCols = false;
      continue;
    }
    if (inAtomLoop) {
      readingCols = false;
      const tokens = t.match(/'[^']*'|"[^"]*"|\S+/g) ?? [];
      if (tokens.length < colNames.length) continue;

      const get = (name: string) => {
        const idx = colNames.indexOf(name);
        return idx >= 0 ? tokens[idx].replace(/^['"]|['"]$/g, '') : '';
      };

      if (modelNumCol === -1) modelNumCol = colNames.indexOf('_atom_site.pdbx_PDB_model_num');
      if (modelNumCol >= 0 && tokens[modelNumCol] !== '1') {
        if (warnings.length === 0) warnings.push('Multi-model mmCIF detected; loaded model 1.');
        continue;
      }

      const group = get('_atom_site.group_PDB') || 'ATOM';
      const alt = get('_atom_site.label_alt_id');
      if (alt && alt !== '.' && alt !== '?' && alt !== 'A') continue;

      const x = Number.parseFloat(get('_atom_site.Cartn_x'));
      const y = Number.parseFloat(get('_atom_site.Cartn_y'));
      const z = Number.parseFloat(get('_atom_site.Cartn_z'));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

      const resName = (get('_atom_site.auth_comp_id') || get('_atom_site.label_comp_id') || 'UNK').toUpperCase();
      const name = get('_atom_site.auth_atom_id') || get('_atom_site.label_atom_id') || 'CA';
      const chainId = get('_atom_site.auth_asym_id') || get('_atom_site.label_asym_id') || 'A';
      const resSeq = Number.parseInt(get('_atom_site.auth_seq_id') || get('_atom_site.label_seq_id') || '0', 10) || 0;
      const bFactor = Number.parseFloat(get('_atom_site.B_iso_or_equiv')) || 0;
      const element = get('_atom_site.type_symbol') || name[0] || 'C';
      const serial = Number.parseInt(get('_atom_site.id') || String(atoms.length + 1), 10) || atoms.length + 1;

      atoms.push({
        serial,
        name,
        resName,
        oneLetter: THREE_TO_ONE[resName] ?? 'X',
        chainId,
        resSeq,
        x,
        y,
        z,
        bFactor,
        element,
        isHet: group === 'HETATM',
      });
    }
  }

  return buildResiduesAndSummary('mmCIF', text, title, pdbId, method, resolution, atoms, [], [], warnings);
}

export function parseStructureAuto(text: string): ParsedStructure {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Structure file content is empty.');
  if (trimmed.includes('_atom_site.')) return parseMmCif(trimmed);
  return parsePdb(trimmed);
}

export function computeContactMap(
  structure: ParsedStructure,
  chainId: string | 'ALL',
  cutoff = 8.0
): ContactMapData {
  const residues =
    chainId === 'ALL' ? structure.residues : structure.residues.filter((r) => r.chainId === chainId);
  const n = residues.length;
  const distances: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  let contactCount = 0;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = dist(residues[i].ca, residues[j].ca);
      distances[i][j] = distances[j][i] = d;
      if (d <= cutoff && Math.abs(i - j) >= 4) contactCount++;
    }
  }
  return { residues, distances, cutoff, contactCount };
}

/**
 * Symmetric 4x4 Jacobi eigendecomposition to find largest eigenvalue/eigenvector
 * for Horn's (1987) unit-quaternion optimal rigid-body superposition.
 */
function maxEigenvector4x4(mat: number[][]): number[] {
  const A = mat.map((r) => r.slice());
  const V = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];

  for (let iter = 0; iter < 50; iter++) {
    let maxVal = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const av = Math.abs(A[i][j]);
        if (av > maxVal) {
          maxVal = av;
          p = i;
          q = j;
        }
      }
    }
    if (maxVal < 1e-12) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = A[q][p] = 0;

    for (let k = 0; k < 4; k++) {
      if (k === p || k === q) continue;
      const akp = A[k][p];
      const akq = A[k][q];
      A[k][p] = A[p][k] = c * akp - s * akq;
      A[k][q] = A[q][k] = s * akp + c * akq;
    }

    for (let k = 0; k < 4; k++) {
      const vkp = V[k][p];
      const vkq = V[k][q];
      V[k][p] = c * vkp - s * vkq;
      V[k][q] = s * vkp + c * vkq;
    }
  }

  let maxIdx = 0;
  for (let i = 1; i < 4; i++) {
    if (A[i][i] > A[maxIdx][maxIdx]) maxIdx = i;
  }
  return [V[0][maxIdx], V[1][maxIdx], V[2][maxIdx], V[3][maxIdx]];
}

/**
 * Exact Kabsch / Horn optimal rigid-body Cα superposition and RMSD.
 */
export function computeKabschRmsd(
  refResidues: ResidueNode[],
  targetResidues: ResidueNode[]
): RmsdResult {
  const n = Math.min(refResidues.length, targetResidues.length);
  if (n < 3) {
    throw new Error('At least 3 paired Cα residues are required for rigid-body superposition.');
  }

  const refMean: Vec3 = { x: 0, y: 0, z: 0 };
  const tgtMean: Vec3 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < n; i++) {
    refMean.x += refResidues[i].ca.x;
    refMean.y += refResidues[i].ca.y;
    refMean.z += refResidues[i].ca.z;
    tgtMean.x += targetResidues[i].ca.x;
    tgtMean.y += targetResidues[i].ca.y;
    tgtMean.z += targetResidues[i].ca.z;
  }
  refMean.x /= n; refMean.y /= n; refMean.z /= n;
  tgtMean.x /= n; tgtMean.y /= n; tgtMean.z /= n;

  // Cross-covariance elements S_ab = sum(target_a * ref_b)
  let Sxx = 0, Sxy = 0, Sxz = 0;
  let Syx = 0, Syy = 0, Syz = 0;
  let Szx = 0, Szy = 0, Szz = 0;

  for (let i = 0; i < n; i++) {
    const tx = targetResidues[i].ca.x - tgtMean.x;
    const ty = targetResidues[i].ca.y - tgtMean.y;
    const tz = targetResidues[i].ca.z - tgtMean.z;
    const rx = refResidues[i].ca.x - refMean.x;
    const ry = refResidues[i].ca.y - refMean.y;
    const rz = refResidues[i].ca.z - refMean.z;
    Sxx += tx * rx; Sxy += tx * ry; Sxz += tx * rz;
    Syx += ty * rx; Syy += ty * ry; Syz += ty * rz;
    Szx += tz * rx; Szy += tz * ry; Szz += tz * rz;
  }

  // Horn's symmetric 4x4 matrix N
  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ];

  const [w, x, y, z] = maxEigenvector4x4(N);
  // Quaternion to proper rotation matrix R (det = +1)
  const R = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];

  const transformedTargetCoords: Vec3[] = [];
  const perResidueDev: RmsdResult['perResidueDev'] = [];
  let sumSq = 0;
  let maxDev = 0;

  for (let i = 0; i < n; i++) {
    const tx = targetResidues[i].ca.x - tgtMean.x;
    const ty = targetResidues[i].ca.y - tgtMean.y;
    const tz = targetResidues[i].ca.z - tgtMean.z;
    const rx = R[0][0] * tx + R[0][1] * ty + R[0][2] * tz + refMean.x;
    const ry = R[1][0] * tx + R[1][1] * ty + R[1][2] * tz + refMean.y;
    const rz = R[2][0] * tx + R[2][1] * ty + R[2][2] * tz + refMean.z;
    const pt = { x: rx, y: ry, z: rz };
    transformedTargetCoords.push(pt);

    const d = dist(pt, refResidues[i].ca);
    sumSq += d * d;
    if (d > maxDev) maxDev = d;
    perResidueDev.push({
      index: i + 1,
      labelA: `${refResidues[i].oneLetter}${refResidues[i].resSeq}`,
      labelB: `${targetResidues[i].oneLetter}${targetResidues[i].resSeq}`,
      distance: d,
    });
  }

  return {
    alignedPairs: n,
    rmsd: Math.sqrt(sumSq / n),
    maxDeviation: maxDev,
    perResidueDev,
    transformedTargetCoords,
  };
}
