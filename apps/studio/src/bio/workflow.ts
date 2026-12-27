import { PkaScaleName } from './constants';
import { analyzeEvolution, EvolutionAnalysisResult } from './evolution';
import { analyzeMutations, MutationAnalysisResult } from './mutation';
import {
  analyzeProteinSequence,
  ProteinProfile,
  scanMotifs,
  sha256Hex,
  validateProteinSequence,
  MotifHit,
} from './protein';

export type WorkflowNodeType =
  | 'validate_fasta'
  | 'physicochemical_profile'
  | 'motif_scan'
  | 'mutation_delta'
  | 'msa_conservation'
  | 'generate_report';

export interface WorkflowNodeSpec {
  id: string;
  type: WorkflowNodeType;
  label: string;
  description: string;
  dependsOn: string[];
  params?: Record<string, string | number | boolean>;
}

export interface WorkflowStepResult {
  nodeId: string;
  label: string;
  type: WorkflowNodeType;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  durationMs: number;
  summary: string;
  artifactHash: string;
  error?: string;
}

export interface WorkflowRunOutput {
  workflowId: string;
  workflowName: string;
  executedAt: string;
  executionOrder: string[];
  steps: WorkflowStepResult[];
  totalDurationMs: number;
  status: 'completed' | 'failed';
  provenanceHash: string;
  profile?: ProteinProfile;
  motifs?: MotifHit[];
  mutationResult?: MutationAnalysisResult;
  evolutionResult?: EvolutionAnalysisResult;
  reportMarkdown?: string;
}

export const DEFAULT_PROTEIN_DAG: WorkflowNodeSpec[] = [
  {
    id: 'n_validate',
    type: 'validate_fasta',
    label: 'Validate Sequence',
    description: 'Strict IUPAC code & FASTA structure verification',
    dependsOn: [],
  },
  {
    id: 'n_profile',
    type: 'physicochemical_profile',
    label: 'Biophysical Profile',
    description: 'MW, pI, GRAVY, A280 extinction, DIWV & aliphatic index',
    dependsOn: ['n_validate'],
  },
  {
    id: 'n_motifs',
    type: 'motif_scan',
    label: 'PROSITE Motif Scan',
    description: 'Consensus PTM, phosphorylation & binding site search',
    dependsOn: ['n_validate'],
  },
  {
    id: 'n_mutation',
    type: 'mutation_delta',
    label: 'Mutation Delta Scoring',
    description: 'BLOSUM62, Grantham distance & motif gain/loss',
    dependsOn: ['n_profile', 'n_motifs'],
  },
  {
    id: 'n_msa',
    type: 'msa_conservation',
    label: 'Conservation & Tree',
    description: 'Shannon entropy, pairwise identity & NJ phylogram',
    dependsOn: ['n_validate'],
  },
  {
    id: 'n_report',
    type: 'generate_report',
    label: 'Reproducible Report',
    description: 'Assemble Markdown summary with SHA-256 provenance',
    dependsOn: ['n_mutation', 'n_msa'],
  },
];

/**
 * Deterministic topological sort with cycle detection (Kahn's algorithm).
 */
export function topologicalSortDag(nodes: WorkflowNodeSpec[]): string[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const children = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    children.set(n.id, []);
  }
  for (const n of nodes) {
    for (const dep of n.dependsOn) {
      if (!byId.has(dep)) {
        throw new Error(`Node '${n.id}' depends on missing node '${dep}'.`);
      }
      children.get(dep)!.push(n.id);
      inDegree.set(n.id, (inDegree.get(n.id) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    order.push(cur);
    for (const next of children.get(cur) ?? []) {
      const nd = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nd);
      if (nd === 0) queue.push(next);
    }
  }

  if (order.length !== nodes.length) {
    throw new Error('Workflow DAG contains a dependency cycle and cannot execute.');
  }
  return order;
}

export function executeWorkflowDag(
  nodes: WorkflowNodeSpec[],
  context: {
    workflowName: string;
    sequenceName: string;
    rawSequence: string;
    mutations: string;
    msaFasta: string;
    pkaScale: PkaScaleName;
    pH: number;
    hydropathyWindow: number;
  }
): WorkflowRunOutput {
  const order = topologicalSortDag(nodes);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stepResults: WorkflowStepResult[] = [];
  const failedIds = new Set<string>();

  let profile: ProteinProfile | undefined;
  let motifs: MotifHit[] | undefined;
  let mutationResult: MutationAnalysisResult | undefined;
  let evolutionResult: EvolutionAnalysisResult | undefined;
  let reportMarkdown: string | undefined;
  let validatedSeq = '';

  const t0All = performance.now();

  for (const id of order) {
    const node = byId.get(id)!;
    const t0 = performance.now();

    if (node.dependsOn.some((dep) => failedIds.has(dep))) {
      stepResults.push({
        nodeId: id,
        label: node.label,
        type: node.type,
        status: 'skipped',
        durationMs: 0,
        summary: 'Skipped due to upstream step failure.',
        artifactHash: '',
      });
      failedIds.add(id);
      continue;
    }

    try {
      let summary = '';
      let hashInput = '';

      if (node.type === 'validate_fasta') {
        const res = validateProteinSequence(context.rawSequence);
        if (!res.valid) throw new Error(res.errors.join(' '));
        validatedSeq = res.sequence;
        summary = `Validated ${res.length} residues (${res.standardCount} standard IUPAC, ${res.ambiguousChars.length} ambiguous).`;
        hashInput = validatedSeq;
      } else if (node.type === 'physicochemical_profile') {
        const seq = validatedSeq || validateProteinSequence(context.rawSequence).sequence;
        profile = analyzeProteinSequence(seq, {
          pkaScale: context.pkaScale,
          pH: context.pH,
          hydropathyWindow: context.hydropathyWindow,
        });
        summary = `MW ${(profile.molecularWeightAvgDa / 1000).toFixed(2)} kDa · pI ${profile.isoelectricPoint.toFixed(2)} · GRAVY ${profile.gravy.toFixed(3)} · II ${profile.instabilityIndex.toFixed(1)} (${profile.stabilityClass}).`;
        hashInput = `${profile.sha256}:${profile.pkaScale}:${profile.pH}`;
      } else if (node.type === 'motif_scan') {
        const seq = validatedSeq || validateProteinSequence(context.rawSequence).sequence;
        const res = scanMotifs(seq);
        motifs = res.hits;
        summary = `Scanned 10 PROSITE consensus patterns; found ${motifs.length} hit(s).`;
        hashInput = JSON.stringify(motifs.map((h) => `${h.motifId}@${h.start}`));
      } else if (node.type === 'mutation_delta') {
        const seq = validatedSeq || validateProteinSequence(context.rawSequence).sequence;
        if (!context.mutations.trim()) {
          summary = 'No mutations specified; skipped variant delta calculation.';
          hashInput = 'no_mutations';
        } else {
          mutationResult = analyzeMutations(seq, context.mutations, {
            pkaScale: context.pkaScale,
            pH: context.pH,
          });
          summary = `Scored ${mutationResult.mutations.length} substitution(s) · ΔMW ${mutationResult.combinedDeltaMW.toFixed(2)} Da · ΔpI ${mutationResult.combinedDeltaPI.toFixed(2)}.`;
          hashInput = mutationResult.mutantSequence;
        }
      } else if (node.type === 'msa_conservation') {
        evolutionResult = analyzeEvolution(context.msaFasta, 'Neighbor-Joining');
        summary = `Aligned ${evolutionResult.ids.length} sequences (${evolutionResult.alignmentLength} cols) · Mean identity ${evolutionResult.meanIdentity.toFixed(1)}% · Mean conservation ${(evolutionResult.meanConservation * 100).toFixed(1)}%.`;
        hashInput = evolutionResult.sha256;
      } else if (node.type === 'generate_report') {
        const lines: string[] = [
          `# HelixHub Workflow Report — ${context.sequenceName}`,
          ``,
          `- Workflow: ${context.workflowName}`,
          `- Executed: ${new Date().toISOString()}`,
          `- Input SHA-256: \`${profile?.sha256 ?? sha256Hex(context.rawSequence)}\``,
          ``,
        ];
        if (profile) {
          lines.push(
            `## Physicochemical Profile`,
            `- Length: ${profile.length} aa`,
            `- Average MW: ${profile.molecularWeightAvgDa.toFixed(2)} Da`,
            `- Theoretical pI (${profile.pkaScale}): ${profile.isoelectricPoint.toFixed(2)}`,
            `- Net Charge (pH ${profile.pH.toFixed(1)}): ${profile.netChargeAtPH.toFixed(2)}`,
            `- GRAVY: ${profile.gravy.toFixed(3)}`,
            `- Instability Index: ${profile.instabilityIndex.toFixed(2)} (${profile.stabilityClass})`,
            `- Aliphatic Index: ${profile.aliphaticIndex.toFixed(2)}`,
            ``
          );
        }
        if (mutationResult) {
          lines.push(`## Mutation Analysis`);
          for (const d of mutationResult.mutations) {
            lines.push(`- **${d.mutation.label}**: BLOSUM62 ${d.blosum62}, Grantham ${d.grantham} (${d.granthamClass}), ΔHydropathy ${d.deltaHydropathy.toFixed(2)}`);
          }
          lines.push(``);
        }
        reportMarkdown = lines.join('\n');
        summary = `Generated reproducible Markdown report (${reportMarkdown.length} chars).`;
        hashInput = reportMarkdown;
      }

      const dt = Math.max(0.1, performance.now() - t0);
      stepResults.push({
        nodeId: id,
        label: node.label,
        type: node.type,
        status: 'completed',
        durationMs: Number(dt.toFixed(2)),
        summary,
        artifactHash: sha256Hex(hashInput).slice(0, 12),
      });
    } catch (err) {
      failedIds.add(id);
      const dt = Math.max(0.1, performance.now() - t0);
      stepResults.push({
        nodeId: id,
        label: node.label,
        type: node.type,
        status: 'failed',
        durationMs: Number(dt.toFixed(2)),
        summary: 'Execution halted due to validation or compute error.',
        artifactHash: '',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const totalDurationMs = Number(Math.max(0.1, performance.now() - t0All).toFixed(2));
  const provenanceHash = sha256Hex(
    JSON.stringify({
      order,
      hashes: stepResults.map((s) => `${s.nodeId}:${s.status}:${s.artifactHash}`),
    })
  );

  return {
    workflowId: `wf_${provenanceHash.slice(0, 8)}`,
    workflowName: context.workflowName,
    executedAt: new Date().toISOString(),
    executionOrder: order,
    steps: stepResults,
    totalDurationMs,
    status: failedIds.size === 0 ? 'completed' : 'failed',
    provenanceHash,
    profile,
    motifs,
    mutationResult,
    evolutionResult,
    reportMarkdown,
  };
}
