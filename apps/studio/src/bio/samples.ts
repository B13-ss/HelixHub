/**
 * Verified canonical reference protein sequences & clearly labeled analytical
 * 3D geometry benchmarks for offline deterministic testing.
 */

export interface ReferenceProtein {
  id: string;
  name: string;
  accession: string;
  organism: string;
  sourceLabel: string;
  defaultMutations: string;
  pairComparisonLabel: string;
  pairComparisonSeq: string;
  fasta: string;
  notes: string;
}

export const REFERENCE_PROTEINS: ReferenceProtein[] = [
  {
    id: 'ubiquitin_human',
    name: 'Human Ubiquitin',
    accession: 'P0CG48',
    organism: 'Homo sapiens',
    sourceLabel: 'UniProt canonical sequence (76 aa)',
    defaultMutations: 'K48R, I44A',
    pairComparisonLabel: 'S. cerevisiae Ubiquitin (P0CG63, 76 aa)',
    pairComparisonSeq:
      'MQIFVKTLTGKTITLEVESSDTIDNVKSKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG',
    fasta: `>sp|P0CG48|UBB_HUMAN Ubiquitin (mature 76 aa) OS=Homo sapiens OX=9606 GN=UBB
MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYN
IQKESTLHLVLRLRGG`,
    notes:
      'Highly conserved 76-residue regulatory protein. Classic K48R blocks K48-linked polyubiquitination; I44A disrupts the canonical hydrophobic binding patch.',
  },
  {
    id: 'crambin_1crn',
    name: 'Crambin',
    accession: 'P01542',
    organism: 'Crambe abyssinica',
    sourceLabel: 'UniProt / PDB 1CRN canonical (46 aa)',
    defaultMutations: 'C3S, P22A',
    pairComparisonLabel: 'Human Ubiquitin (P0CG48, 76 aa)',
    pairComparisonSeq:
      'MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG',
    fasta: `>sp|P01542|CRAM_CRAAB Crambin OS=Crambe abyssinica OX=3721
TTCCPSIVARSNFNVCRLPGTPEALCATYTGCIIIPGATCPGDYAN`,
    notes:
      'Small hydrophobic seed protein (46 aa) stabilized by three disulfide bonds (6 cysteines). Useful benchmark for A280 oxidized vs reduced extinction shifts.',
  },
  {
    id: 'insulin_chains',
    name: 'Human Insulin B-Chain',
    accession: 'P01308',
    organism: 'Homo sapiens',
    sourceLabel: 'UniProt mature B-chain (residues 25–54, 30 aa)',
    defaultMutations: 'P28D, H10D',
    pairComparisonLabel: 'Human Insulin A-Chain (residues 90–110, 21 aa)',
    pairComparisonSeq: 'GIVEQCCTSICSLYQLENYCN',
    fasta: `>sp|P01308|INS_HUMAN Insulin mature B-chain (25-54) OS=Homo sapiens OX=9606 GN=INS
FVNQHLCGSHLVEALYLVCGERGFFYTPKT`,
    notes:
      'Mature human insulin B-chain (30 aa). P28D mimics the fast-acting insulin aspart analog design that weakens dimerization.',
  },
  {
    id: 'trp_cage_1l2y',
    name: 'Trp-cage Miniprotein',
    accession: '1L2Y',
    organism: 'Synthetic construct',
    sourceLabel: 'PDB 1L2Y designed sequence (20 aa)',
    defaultMutations: 'W6A, P18G',
    pairComparisonLabel: 'Crambin (P01542, 46 aa)',
    pairComparisonSeq: 'TTCCPSIVARSNFNVCRLPGTPEALCATYTGCIIIPGATCPGDYAN',
    fasta: `>1L2Y_1|Trp-cage miniprotein (TC5b) OS=Synthetic construct
NLYIQWLKDGGPSSGRPPPS`,
    notes:
      'Fast-folding 20-residue designed miniprotein featuring a buried Trp6 hydrophobic core packed against a polyproline helix.',
  },
];

/**
 * Honest MSA set combining two verified orthologs (Human P0CG48 & Yeast P0CG63)
 * with three explicitly labeled synthetic Ubiquitin surface-variant sequences
 * so evolutionary entropy and NJ tree layout are clear and scientifically transparent.
 */
export const SAMPLE_MSA_FASTA = `>Human_WT_P0CG48
MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG
>Yeast_WT_P0CG63
MQIFVKTLTGKTITLEVESSDTIDNVKSKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG
>Variant_K48R_K63R
MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGRQLEDGRTLSDYNIQRESTLHLVLRLRGG
>Variant_Patch_L8A_I44A
MQIFVKTATGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLAFAGKQLEDGRTLSDYNIQKESTLHLVLRLRGG
>Variant_Acidic_D52N_E64Q
MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLENGRTLSDYNIQKQSTLHLVLRLRGG`;

/**
 * Generates an idealized analytical alpha-helix-turn-helix backbone PDB string
 * (explicitly labeled as analytical benchmark geometry — NOT an X-ray crystal).
 */
export function buildAnalyticalHelixTurnHelixPdb(perturbScale = 0): string {
  const seq = 'AEAAAKEAAAKEAAAKGGGGAAEAAAKEAAAKEAAA'; // 36 aa H-turn-H synthetic peptide
  const three: Record<string, string> = { A: 'ALA', E: 'GLU', K: 'LYS', G: 'GLY' };
  const lines: string[] = [
    `HEADER    SYNTHETIC BENCHMARK                     01-JAN-26   ${perturbScale === 0 ? 'AN01' : 'AN02'}`,
    `TITLE     ANALYTICAL IDEALIZED ALPHA-HELIX-TURN-HELIX (${perturbScale === 0 ? 'REFERENCE' : 'PERTURBED'})`,
    `EXPDTA    THEORETICAL MODEL (ANALYTICAL BACKBONE GEOMETRY)`,
    `HELIX    1   1 ALA A    1  LYS A   16  1                                  16`,
    `HELIX    2   2 ALA A   21  ALA A   36  1                                  16`,
  ];

  let serial = 1;
  const pad = (n: number, w: number) => String(n).padStart(w, ' ');
  const f = (n: number) => n.toFixed(3).padStart(8, ' ');

  const addAtom = (name: string, resName: string, resSeq: number, x: number, y: number, z: number, b: number, elem: string) => {
    lines.push(
      `ATOM  ${pad(serial++, 5)}  ${name.padEnd(3, ' ')} ${resName} A${pad(resSeq, 4)}    ${f(x)}${f(y)}${f(z)}  1.00${b.toFixed(2).padStart(6, ' ')}          ${elem.padStart(2, ' ')}`
    );
  };

  for (let i = 0; i < seq.length; i++) {
    const resSeq = i + 1;
    const rn = three[seq[i]] ?? 'ALA';
    let x = 0, y = 0, z = 0;
    let b = 86;

    if (i < 16) {
      // Helix 1 along +Z
      const theta = i * (100 * Math.PI) / 180;
      const r = 2.3;
      x = -5.2 + r * Math.cos(theta);
      y = r * Math.sin(theta);
      z = i * 1.5 - 11.2;
      b = 92 - Math.abs(i - 8) * 0.8;
    } else if (i < 20) {
      // Smooth beta-turn arch connecting Helix 1 to Helix 2
      const t = (i - 15) / 5;
      const angle = Math.PI * t;
      x = -5.2 * Math.cos(angle);
      y = 3.2 * Math.sin(angle);
      z = 11.2 + 2.4 * Math.sin(angle);
      b = 64 + Math.cos(angle) * 4;
    } else {
      // Antiparallel Helix 2 along -Z
      const k = i - 20;
      const theta = k * (100 * Math.PI) / 180 + Math.PI / 3;
      const r = 2.3;
      x = 5.2 + r * Math.cos(theta);
      y = r * Math.sin(theta);
      z = 11.2 - k * 1.5;
      b = 90 - Math.abs(k - 8) * 0.7;
    }

    if (perturbScale > 0) {
      // Smooth hinge drift + thermal ripple for meaningful Kabsch RMSD
      x += Math.sin(i * 0.35) * perturbScale * 1.4;
      y += Math.cos(i * 0.25) * perturbScale * 1.1;
      z += (i > 17 ? (i - 17) * 0.08 * perturbScale : 0);
    }

    // Approximate N, CA, C, O local triad
    addAtom('N', rn, resSeq, x - 0.9, y + 0.5, z - 0.6, b, 'N');
    addAtom('CA', rn, resSeq, x, y, z, b, 'C');
    addAtom('C', rn, resSeq, x + 0.9, y - 0.4, z + 0.6, b, 'C');
    addAtom('O', rn, resSeq, x + 1.4, y - 1.1, z + 1.2, b, 'O');
  }

  lines.push('TER');
  lines.push('END');
  return lines.join('\n');
}

export const ANALYTICAL_REFERENCE_PDB = buildAnalyticalHelixTurnHelixPdb(0);
export const ANALYTICAL_PERTURBED_PDB = buildAnalyticalHelixTurnHelixPdb(1.15);
