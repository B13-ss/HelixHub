import os from 'node:os';

export type ModelStatus = 'available' | 'requires_worker' | 'planned';

export interface RegisteredModelAdapter {
  id: string;
  name: string;
  family: 'CPU Biophysical' | 'Protein Language Model' | 'Structure Prediction' | 'Inverse Folding' | 'Research Assistant';
  version: string;
  status: ModelStatus;
  executionTarget: 'In-Browser / Node CPU' | 'Server API' | 'Python/PyTorch Worker (GPU/CPU)';
  license: string;
  parameters: string;
  memoryRequirement: string;
  upstream: string;
  capabilities: string[];
  reason: string;
}

export interface RuntimeStatusPayload {
  platformVersion: string;
  checkedAt: string;
  hardware: {
    arch: string;
    platform: string;
    nodeVersion: string;
    cpuCount: number;
    cpuModel: string;
    totalMemoryGB: number;
    freeMemoryGB: number;
    gpuAvailable: boolean;
    gpuNote: string;
  };
  geminiConfigured: boolean;
  adapters: RegisteredModelAdapter[];
}

export function getRegisteredAdapters(geminiConfigured: boolean): RegisteredModelAdapter[] {
  return [
    {
      id: 'helixhub-protein-core',
      name: 'HelixHub Biophysical Engine',
      family: 'CPU Biophysical',
      version: '1.4.0',
      status: 'available',
      executionTarget: 'In-Browser / Node CPU',
      license: 'Apache-2.0',
      parameters: 'Deterministic analytical equations',
      memoryRequirement: '< 32 MB RAM',
      upstream: 'src/bio/protein.ts',
      capabilities: [
        'FASTA parsing & IUPAC validation',
        'MW (avg & monoisotopic), pI (EMBOSS / Lehninger / IPC)',
        'Kyte-Doolittle hydropathy & GRAVY',
        'Pace A280 extinction, DIWV instability, Aliphatic index',
        'PROSITE motif scan & Gotoh BLOSUM62 alignment',
      ],
      reason: 'Validated by 11 automated unit tests; executes natively with zero external weight dependencies.',
    },
    {
      id: 'helixhub-mutation-core',
      name: 'Mutation Physicochemical Scorer',
      family: 'CPU Biophysical',
      version: '1.4.0',
      status: 'available',
      executionTarget: 'In-Browser / Node CPU',
      license: 'Apache-2.0',
      parameters: 'BLOSUM62 + Grantham (1974)',
      memoryRequirement: '< 16 MB RAM',
      upstream: 'src/bio/mutation.ts',
      capabilities: [
        'HGVS/point notation validation against WT reference',
        'BLOSUM62 log-odds & Grantham distance',
        'Single & multi-mutation ΔMW, ΔpI, Δcharge, ΔGRAVY',
        'PROSITE motif disruption/creation diff',
      ],
      reason: 'Available locally. Does not substitute for PLM zero-shot fitness log-likelihood ratios.',
    },
    {
      id: 'helixhub-evolution-core',
      name: 'Evolutionary Conservation & Tree Engine',
      family: 'CPU Biophysical',
      version: '1.4.0',
      status: 'available',
      executionTarget: 'In-Browser / Node CPU',
      license: 'Apache-2.0',
      parameters: 'Shannon Entropy + NJ / UPGMA',
      memoryRequirement: '< 64 MB RAM',
      upstream: 'src/bio/evolution.ts',
      capabilities: [
        'Progressive center-star alignment (≤ 24 seqs)',
        'Column Shannon entropy & weighted conservation',
        'Pairwise identity, similarity & Poisson distance',
        'Neighbor-Joining & UPGMA tree construction',
      ],
      reason: 'Available locally for small/medium families. Use MAFFT/IQ-TREE for large phylogenies.',
    },
    {
      id: 'helixhub-structure-core',
      name: 'Structural Geometry & Kabsch RMSD Engine',
      family: 'CPU Biophysical',
      version: '1.4.0',
      status: 'available',
      executionTarget: 'In-Browser / Node CPU',
      license: 'Apache-2.0',
      parameters: 'Horn (1987) unit-quaternion solver',
      memoryRequirement: '< 64 MB RAM',
      upstream: 'src/bio/structure.ts',
      capabilities: [
        'PDB & mmCIF coordinate parsing',
        'Chain summaries, disulfide SG-SG detection, Rg',
        'Cα–Cα contact map & Ramachandran φ/ψ dihedrals',
        'Exact rigid-body Kabsch/Horn superposition & RMSD',
      ],
      reason: 'Available locally with interactive depth-sorted 3D Canvas viewer.',
    },
    {
      id: 'gemini-research-copilot',
      name: 'AI Research Copilot (Gemini Helium)',
      family: 'Research Assistant',
      version: 'gemini-helium',
      status: geminiConfigured ? 'available' : 'planned',
      executionTarget: 'Server API',
      license: 'Google AI Terms',
      parameters: 'Hosted server-side API',
      memoryRequirement: 'Serverless proxy',
      upstream: 'server.ts → /api/copilot',
      capabilities: [
        'Evidence-grounded interpretation of active analysis JSON',
        'Live Google Search literature retrieval with URL citations',
        'Uncertainty & methodological limitation analysis',
      ],
      reason: geminiConfigured
        ? 'Server-side GEMINI_API_KEY detected; executes via Interactions API with search grounding.'
        : 'Server environment does not currently expose GEMINI_API_KEY. Configure it in Settings > Secrets.',
    },
    {
      id: 'esm2-t33-650m',
      name: 'ESM-2 (esm2_t33_650M_UR50D)',
      family: 'Protein Language Model',
      version: '2.0.0',
      status: 'requires_worker',
      executionTarget: 'Python/PyTorch Worker (GPU/CPU)',
      license: 'MIT',
      parameters: '650M parameters (~2.5 GB fp32)',
      memoryRequirement: '≥ 4 GB VRAM or 8 GB RAM',
      upstream: 'facebookresearch/esm',
      capabilities: [
        '1280-d residue & sequence embeddings',
        'Masked-marginal zero-shot mutation ΔLLR',
        'Unsupervised contact prediction heads',
      ],
      reason: 'Adapter specification registered. Not loaded in this Node.js runtime; never substitutes synthetic embeddings.',
    },
    {
      id: 'esmc-600m',
      name: 'ESMC (esmc_600m)',
      family: 'Protein Language Model',
      version: '1.x',
      status: 'requires_worker',
      executionTarget: 'Python/PyTorch Worker (GPU/CPU)',
      license: 'Cambrian Open / Non-commercial Check Required',
      parameters: '600M parameters',
      memoryRequirement: '≥ 4 GB VRAM (bf16) or 8 GB RAM',
      upstream: 'evolutionaryscale/esm',
      capabilities: [
        'High-capacity protein representations',
        'Zero-shot variant effect log-likelihoods',
      ],
      reason: 'Requires dedicated Python/PyTorch worker with verified weights and license acceptance.',
    },
    {
      id: 'esmfold-v1',
      name: 'ESMFold v1',
      family: 'Structure Prediction',
      version: '1.0',
      status: 'requires_worker',
      executionTarget: 'Python/PyTorch Worker (GPU/CPU)',
      license: 'MIT',
      parameters: '3B LM + Folding Trunk (~12 GB)',
      memoryRequirement: '≥ 16 GB VRAM (chunked) for > 400 aa',
      upstream: 'facebookresearch/esm',
      capabilities: [
        'Single-sequence 3D coordinate prediction',
        'Per-residue pLDDT & PAE estimation',
      ],
      reason: 'Unavailable on CPU-only sandbox without Python/OpenFold/PyTorch weights.',
    },
    {
      id: 'alphafold-adapter',
      name: 'AlphaFold / ColabFold Adapter',
      family: 'Structure Prediction',
      version: '2.3 / 3 (weights restricted)',
      status: 'requires_worker',
      executionTarget: 'Python/PyTorch Worker (GPU/CPU)',
      license: 'Apache-2.0 (AF2) / Restricted (AF3)',
      parameters: 'MSA-conditioned Evoformer / Diffusion',
      memoryRequirement: '≥ 16–24 GB VRAM + database storage',
      upstream: 'google-deepmind/alphafold',
      capabilities: [
        'High-accuracy monomer & multimer prediction',
        'pLDDT & PAE confidence matrices',
      ],
      reason: 'Requires external MSA databases (UniRef/BFD/MGnify) and GPU worker.',
    },
    {
      id: 'proteinmpnn-v1',
      name: 'ProteinMPNN',
      family: 'Inverse Folding',
      version: '1.0.1',
      status: 'requires_worker',
      executionTarget: 'Python/PyTorch Worker (GPU/CPU)',
      license: 'MIT',
      parameters: '1.66M parameters',
      memoryRequirement: '≥ 1 GB VRAM or CPU PyTorch',
      upstream: 'dauparas/ProteinMPNN',
      capabilities: [
        'Structure-conditioned sequence design',
        'Fixed-position & multi-chain symmetry masking',
      ],
      reason: 'Lightweight enough for future CPU Python worker once PyTorch sidecar is deployed.',
    },
  ];
}

export function getRuntimeStatus(): RuntimeStatusPayload {
  const cpus = os.cpus();
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);

  return {
    platformVersion: '1.4.0-rc1',
    checkedAt: new Date().toISOString(),
    hardware: {
      arch: process.arch,
      platform: process.platform,
      nodeVersion: process.version,
      cpuCount: cpus.length,
      cpuModel: cpus[0]?.model?.trim() || 'Unknown CPU',
      totalMemoryGB: Number((totalBytes / 1024 ** 3).toFixed(2)),
      freeMemoryGB: Number((freeBytes / 1024 ** 3).toFixed(2)),
      gpuAvailable: false,
      gpuNote: 'No CUDA/GPU runtime probed in Node.js server sandbox; running deterministic CPU-only engines.',
    },
    geminiConfigured,
    adapters: getRegisteredAdapters(geminiConfigured),
  };
}
