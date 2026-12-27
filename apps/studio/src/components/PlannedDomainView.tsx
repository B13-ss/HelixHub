import React from 'react';
import { ArrowLeft, Clock } from 'lucide-react';
import { NavSectionId } from '../types';

interface DomainSpec {
  title: string;
  release: string;
  summary: string;
  capabilities: string[];
  requiredTools: string[];
  acceptance: string[];
}

const SPECS: Record<'genomics' | 'transcriptomics' | 'singlecell' | 'drugdiscovery', DomainSpec> = {
  genomics: {
    title: 'Genomics',
    release: 'Release 2.0.0',
    summary:
      'Not implemented in this runtime. HelixHub avoids rendering fake variant browsers or simulated FASTQ quality charts until validated bioinformatics tooling is integrated.',
    capabilities: [
      'FASTA / FASTQ ingestion and per-base quality control',
      'Reference genome indexing and region slicing',
      'VCF parsing, normalization, and variant annotation',
      'Alignment pipeline integration (BAM/CRAM inspection)',
      'Reproducible variant summary reports with provenance',
    ],
    requiredTools: ['htslib / pysam', 'bcftools', 'minimap2 or bwa-mem2', 'Python FastAPI worker with object storage'],
    acceptance: [
      'Verified parsing against Genome in a Bottle (GIAB) test VCF slices',
      'Deterministic checksum provenance for reference build (GRCh38/T2T)',
      'Memory-safe streaming for multi-GB FASTQ/BAM inputs',
    ],
  },
  transcriptomics: {
    title: 'Transcriptomics',
    release: 'Release 2.0.0',
    summary:
      'Not implemented in this runtime. Differential expression requires validated count-matrix normalization and dispersion modeling rather than placeholder volcano plots.',
    capabilities: [
      'RNA-seq raw count matrix ingestion (TSV / CSV / MTX)',
      'Library-size QC, gene filtering, and TPM/DESeq2 median-of-ratios normalization',
      'Negative-binomial differential expression (PyDESeq2 / edgeR class)',
      'Gene set & pathway enrichment with multiple-testing correction (FDR)',
    ],
    requiredTools: ['PyDESeq2 / SciPy / statsmodels', 'gseapy or Reactome API', 'Background job runner'],
    acceptance: [
      'Reproduces published fold-changes and adjusted p-values on benchmark count matrices',
      'Clear separation of exploratory PCA/heatmaps from statistically significant hits',
    ],
  },
  singlecell: {
    title: 'Single-cell Analysis',
    release: 'Release 2.0.0',
    summary:
      'Not implemented in this runtime. Single-cell clustering and UMAP embeddings will be added only when backed by genuine Scanpy / AnnData execution.',
    capabilities: [
      'AnnData (.h5ad) and 10x MTX sparse matrix ingestion',
      'Cell/gene QC filtering (mitochondrial %, doublet checks)',
      'Normalization, HVG selection, PCA, neighborhood graph, UMAP',
      'Leiden clustering and marker-gene ranking with cell-type provenance',
    ],
    requiredTools: ['Scanpy', 'AnnData', 'leidenalg / igraph', 'High-RAM Python worker'],
    acceptance: [
      'Deterministic random seeds across PCA, graph construction, and Leiden',
      'Validated end-to-end on PBMC3k reference benchmark',
    ],
  },
  drugdiscovery: {
    title: 'Drug Discovery',
    release: 'Release 2.0.0',
    summary:
      'Not implemented in this runtime. Docking scores and molecular descriptors must clearly separate computational poses from experimentally measured binding affinity or clinical efficacy.',
    capabilities: [
      'SMILES / SDF ingestion and RDKit physicochemical descriptors',
      'Binding-site pocket detection and protein-ligand 3D inspection',
      'AutoDock Vina / DiffDock pose estimation with provenance',
      'Candidate ranking tables with explicit experimental-validation disclaimers',
    ],
    requiredTools: ['RDKit', 'AutoDock Vina / Meeko', 'Optional GPU worker for neural docking'],
    acceptance: [
      'Exact descriptor parity with RDKit reference values',
      'Re-docking RMSD validation benchmark against CASF / PDBbind subsets',
    ],
  },
};

export function PlannedDomainView({
  domain,
  onNavigate,
}: {
  domain: 'genomics' | 'transcriptomics' | 'singlecell' | 'drugdiscovery';
  onNavigate: (id: NavSectionId) => void;
}) {
  const spec = SPECS[domain];
  return (
    <div className="space-y-6 max-w-[960px]">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-300/90">
          <Clock className="w-3.5 h-3.5" />
          Planned · {spec.release} · Unavailable in this runtime
        </div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#F7F7F8]">
          {spec.title}
        </h1>
        <p className="text-sm text-neutral-400 leading-relaxed max-w-2xl">
          {spec.summary}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#F7F7F8]">Planned Capabilities</h2>
          <ul className="space-y-1.5 text-xs text-neutral-300 list-disc pl-4">
            {spec.capabilities.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>

        <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#F7F7F8]">Required Scientific Stack</h2>
          <ul className="space-y-1.5 text-xs font-mono text-neutral-300 list-disc pl-4">
            {spec.requiredTools.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      </div>

      <div className="bg-[#0D0E10] border border-[#1F2124] rounded-lg p-5 space-y-2.5">
        <h2 className="text-sm font-semibold text-[#F7F7F8]">Acceptance Criteria Before Activation</h2>
        <ul className="space-y-1.5 text-xs text-neutral-400 list-disc pl-4">
          {spec.acceptance.map((a) => <li key={a}>{a}</li>)}
        </ul>
      </div>

      <button
        type="button"
        onClick={() => onNavigate('protein')}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#D1FE17] text-[#050505] text-xs font-semibold hover:bg-[#BEEC00]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Return to validated Protein Intelligence
      </button>
    </div>
  );
}
