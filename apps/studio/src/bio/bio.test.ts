import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignPairwise,
  analyzeProteinSequence,
  parseFasta,
  scanMotifs,
  sha256Hex,
  validateProteinSequence,
} from './protein';
import { analyzeMutations, parseAndValidateMutations } from './mutation';
import { analyzeEvolution } from './evolution';
import {
  computeContactMap,
  computeKabschRmsd,
  parseMmCif,
  parsePdb,
} from './structure';
import {
  DEFAULT_PROTEIN_DAG,
  executeWorkflowDag,
  topologicalSortDag,
} from './workflow';
import {
  ANALYTICAL_PERTURBED_PDB,
  ANALYTICAL_REFERENCE_PDB,
  REFERENCE_PROTEINS,
  SAMPLE_MSA_FASTA,
} from './samples';

test('sha256Hex matches standard NIST vector for "abc"', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('parseFasta extracts UniProt metadata accurately', () => {
  const ub = REFERENCE_PROTEINS[0];
  const parsed = parseFasta(ub.fasta);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].accession, 'P0CG48');
  assert.equal(parsed[0].entryName, 'UBB_HUMAN');
  assert.equal(parsed[0].organism, 'Homo sapiens');
  assert.equal(parsed[0].gene, 'UBB');
  assert.equal(parsed[0].sequence.length, 76);
});

test('validateProteinSequence rejects invalid characters and flags ambiguous codes', () => {
  const bad = validateProteinSequence('MQIFV123$#Z');
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.includes('Invalid non-IUPAC')));
  assert.equal(bad.ambiguousChars.length, 1);
  assert.equal(bad.ambiguousChars[0].char, 'Z');

  const empty = validateProteinSequence('   ');
  assert.equal(empty.valid, false);
});

test('analyzeProteinSequence matches textbook Human Ubiquitin properties', () => {
  const ub = REFERENCE_PROTEINS[0];
  const profile = analyzeProteinSequence(ub.fasta, { pkaScale: 'EMBOSS', pH: 7.4, hydropathyWindow: 9 });
  assert.equal(profile.length, 76);
  // ExPASy average MW for mature human ubiquitin is ~8564.8 Da
  assert.ok(Math.abs(profile.molecularWeightAvgDa - 8564.84) < 1.5, `MW=${profile.molecularWeightAvgDa}`);
  // 0 Trp, 1 Tyr -> 1490 M-1 cm-1
  assert.equal(profile.extinctionReduced, 1490);
  assert.equal(profile.extinctionOxidized, 1490);
  // With 11 (K+R) balanced against 11 (D+E), EMBOSS pKa (N-term 8.6, H 6.5, K 10.8) gives ~7.54
  assert.ok(Math.abs(profile.isoelectricPoint - 7.54) < 0.08, `EMBOSS pI=${profile.isoelectricPoint}`);
  const ipcProfile = analyzeProteinSequence(ub.fasta, { pkaScale: 'IPC_protein', pH: 7.4 });
  assert.ok(ipcProfile.isoelectricPoint > 6.5 && ipcProfile.isoelectricPoint < 7.2, `IPC pI=${ipcProfile.isoelectricPoint}`);
  // GRAVY is mildly hydrophilic (~-0.489)
  assert.ok(profile.gravy < -0.4 && profile.gravy > -0.6, `GRAVY=${profile.gravy}`);
  assert.ok(profile.hydropathyProfile.length === 76 - 9 + 1);
  assert.ok(profile.chargeCurve.length === 29);
});

test('scanMotifs finds expected consensus patterns and rejects unsafe regex', () => {
  const res = scanMotifs('AAAANATAGKSTAAARGDAAA');
  assert.equal(res.error, undefined);
  assert.ok(res.hits.some((h) => h.motifId === 'PS00001')); // N-glycosylation NATA
  assert.ok(res.hits.some((h) => h.motifId === 'PS00016')); // RGD

  const unsafe = scanMotifs('ACDEFGH', '(A+)+B');
  assert.ok(unsafe.error && unsafe.error.includes('Nested quantifiers'));
});

test('alignPairwise distinguishes Human vs Yeast Ubiquitin (3 substitutions)', () => {
  const human = parseFasta(REFERENCE_PROTEINS[0].fasta)[0].sequence;
  const yeast = REFERENCE_PROTEINS[0].pairComparisonSeq;
  const aln = alignPairwise(human, yeast, { mode: 'global', gapOpen: 10, gapExtend: 1 });
  assert.equal(aln.alignedLength, 76);
  assert.equal(aln.identicalCount, 73);
  assert.equal(aln.gapCount, 0);
  assert.ok(Math.abs(aln.percentIdentity - (73 / 76) * 100) < 0.01);
});

test('mutation validation enforces WT match, bounds, and non-synonymous changes', () => {
  const human = parseFasta(REFERENCE_PROTEINS[0].fasta)[0].sequence;
  const invalid = parseAndValidateMutations('A48R, K99R, K48K', human);
  assert.equal(invalid.mutations.length, 0);
  assert.equal(invalid.errors.length, 3);

  const ok = analyzeMutations(human, 'K48R, I44A', { pkaScale: 'EMBOSS', pH: 7.4 });
  assert.equal(ok.mutations.length, 2);
  assert.equal(ok.mutations[0].blosum62, 2); // K->R conservative in BLOSUM62
  assert.equal(ok.mutations[1].blosum62, -1); // I->A
  assert.ok(ok.combinedDeltaMW < 0); // K->R +28, I->A -42 => ~-14 Da net
});

test('analyzeEvolution computes conservation, identity matrix, and phylogenetic tree', () => {
  const evo = analyzeEvolution(SAMPLE_MSA_FASTA, 'Neighbor-Joining');
  assert.equal(evo.ids.length, 5);
  assert.equal(evo.alignmentLength, 76);
  assert.equal(evo.autoAligned, false);
  assert.ok(evo.meanIdentity > 90 && evo.meanIdentity < 100);
  assert.ok(evo.meanConservation > 0.9);
  assert.ok(evo.tree !== null && evo.tree.children?.length === 2);
  // Most columns are strictly conserved (entropy 0)
  assert.equal(evo.columns[0].entropyBits, 0);
  // Position 48 has K (4x) and R (1x) -> entropy > 0
  assert.ok(evo.columns[47].entropyBits > 0.5);
});

test('PDB parser, contact map, and Kabsch RMSD are exact', () => {
  const ref = parsePdb(ANALYTICAL_REFERENCE_PDB);
  const pert = parsePdb(ANALYTICAL_PERTURBED_PDB);
  assert.equal(ref.residues.length, 36);
  assert.equal(ref.chains.length, 1);
  assert.equal(ref.ssSource, 'PDB HELIX/SHEET records');
  assert.ok(ref.radiusOfGyration > 4);

  const cmap = computeContactMap(ref, 'A', 8.0);
  assert.ok(cmap.contactCount > 0);

  // Self-RMSD must be zero
  const selfRmsd = computeKabschRmsd(ref.residues, ref.residues);
  assert.ok(selfRmsd.rmsd < 1e-6, `self RMSD=${selfRmsd.rmsd}`);

  // Rigidly translated/rotated copy must have ~0 RMSD
  const shifted = ref.residues.map((r) => ({
    ...r,
    ca: {
      x: r.ca.y + 12.5,
      y: -r.ca.x - 4.2,
      z: r.ca.z + 7.8,
    },
  }));
  const rigidRmsd = computeKabschRmsd(ref.residues, shifted);
  assert.ok(rigidRmsd.rmsd < 1e-5, `rigid RMSD=${rigidRmsd.rmsd}`);

  // Perturbed conformer must produce measurable RMSD > 0.5 Å
  const pertRmsd = computeKabschRmsd(ref.residues, pert.residues);
  assert.ok(pertRmsd.rmsd > 0.5 && pertRmsd.rmsd < 10, `pert RMSD=${pertRmsd.rmsd}`);
});

test('parseMmCif parses minimal _atom_site loop correctly', () => {
  const cif = `
data_TEST
_entry.id TEST
_struct.title 'Minimal Test Peptide'
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.type_symbol
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.B_iso_or_equiv
ATOM 1 C CA ALA A 1 0.000 0.000 0.000 85.0
ATOM 2 C CA GLY A 2 3.800 0.000 0.000 88.0
ATOM 3 C CA VAL A 3 5.200 3.500 0.000 90.0
`;
  const s = parseMmCif(cif);
  assert.equal(s.format, 'mmCIF');
  assert.equal(s.residues.length, 3);
  assert.equal(s.chains[0].sequence, 'AGV');
});

test('workflow DAG detects cycles and executes Protein Intelligence pipeline', () => {
  assert.throws(() =>
    topologicalSortDag([
      { id: 'a', type: 'validate_fasta', label: 'A', description: '', dependsOn: ['b'] },
      { id: 'b', type: 'motif_scan', label: 'B', description: '', dependsOn: ['a'] },
    ])
  );

  const output = executeWorkflowDag(DEFAULT_PROTEIN_DAG, {
    workflowName: 'Test Pipeline',
    sequenceName: 'Human Ubiquitin',
    rawSequence: REFERENCE_PROTEINS[0].fasta,
    mutations: 'K48R',
    msaFasta: SAMPLE_MSA_FASTA,
    pkaScale: 'EMBOSS',
    pH: 7.4,
    hydropathyWindow: 9,
  });
  assert.equal(output.status, 'completed');
  assert.equal(output.steps.length, 6);
  assert.ok(output.steps.every((s) => s.status === 'completed'));
  assert.ok(output.provenanceHash.length === 64);
  assert.ok(output.reportMarkdown && output.reportMarkdown.includes('Physicochemical Profile'));
});
