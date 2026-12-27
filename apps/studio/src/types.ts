import { PkaScaleName } from './bio/constants';
import { EvolutionAnalysisResult } from './bio/evolution';
import { MutationAnalysisResult } from './bio/mutation';
import { MotifHit, ProteinProfile } from './bio/protein';
import { ParsedStructure, RmsdResult } from './bio/structure';
import { WorkflowRunOutput } from './bio/workflow';

export type NavSectionId =
  | 'overview'
  | 'protein'
  | 'mutation'
  | 'evolution'
  | 'structure'
  | 'workflows'
  | 'vertical_ai'
  | 'training_lab'
  | 'models'
  | 'projects'
  | 'reports'
  | 'settings'
  | 'genomics'
  | 'transcriptomics'
  | 'singlecell'
  | 'drugdiscovery';

export interface WorkspacePreferences {
  pkaScale: PkaScaleName;
  defaultPH: number;
  hydropathyWindow: number;
  contactCutoff: number;
  gapOpen: number;
  gapExtend: number;
}

export interface SavedAnalysisRun {
  id: string;
  projectId: string;
  createdAt: string;
  kind: 'protein' | 'mutation' | 'evolution' | 'structure' | 'workflow';
  title: string;
  summary: string;
  sha256: string;
  payload: Record<string, unknown>;
}

export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface ActiveWorkspaceData {
  sequenceLabel: string;
  accession: string;
  organism: string;
  rawFasta: string;
  profile: ProteinProfile | null;
  motifs: MotifHit[];
  mutationsInput: string;
  mutationResult: MutationAnalysisResult | null;
  msaFasta: string;
  evolutionResult: EvolutionAnalysisResult | null;
  structureRaw: string;
  structureLabel: string;
  structure: ParsedStructure | null;
  compareStructureRaw: string;
  compareStructure: ParsedStructure | null;
  rmsdResult: RmsdResult | null;
  lastWorkflowRun: WorkflowRunOutput | null;
}

export interface NavItemSpec {
  id: NavSectionId;
  label: string;
  group: 'Workspace' | 'Protein & Structural' | 'Automation & AI' | 'Planned Domains';
  implemented: boolean;
  releaseTarget?: string;
}

export const NAV_ITEMS: NavItemSpec[] = [
  { id: 'overview', label: 'Overview', group: 'Workspace', implemented: true },
  { id: 'projects', label: 'Projects & Datasets', group: 'Workspace', implemented: true },
  { id: 'reports', label: 'Reports', group: 'Workspace', implemented: true },
  { id: 'settings', label: 'Settings', group: 'Workspace', implemented: true },

  { id: 'protein', label: 'Protein Intelligence', group: 'Protein & Structural', implemented: true },
  { id: 'mutation', label: 'Mutation Analysis', group: 'Protein & Structural', implemented: true },
  { id: 'evolution', label: 'Evolutionary Biology', group: 'Protein & Structural', implemented: true },
  { id: 'structure', label: 'Structure Intelligence', group: 'Protein & Structural', implemented: true },

  { id: 'workflows', label: 'Scientific Workflows', group: 'Automation & AI', implemented: true },
  { id: 'vertical_ai', label: 'Vertical AI Hub', group: 'Automation & AI', implemented: true },
  { id: 'models', label: 'Model Library', group: 'Automation & AI', implemented: true },
  { id: 'training_lab', label: 'Training Lab', group: 'Automation & AI', implemented: true },

  { id: 'genomics', label: 'Genomics', group: 'Planned Domains', implemented: false, releaseTarget: 'v2.0' },
  { id: 'transcriptomics', label: 'Transcriptomics', group: 'Planned Domains', implemented: false, releaseTarget: 'v2.0' },
  { id: 'singlecell', label: 'Single-cell Analysis', group: 'Planned Domains', implemented: false, releaseTarget: 'v2.0' },
  { id: 'drugdiscovery', label: 'Drug Discovery', group: 'Planned Domains', implemented: false, releaseTarget: 'v2.0' },
];
