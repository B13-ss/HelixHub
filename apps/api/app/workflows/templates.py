"""Built-in reproducible workflow templates (clean-room MIT blueprints)."""

from __future__ import annotations

from .schema import WorkflowSpec, WorkflowStep

TEMPLATES: dict[str, WorkflowSpec] = {
    "protein_intelligence_v1": WorkflowSpec(
        id="protein_intelligence_v1",
        name="Protein Intelligence Core Pipeline",
        version="1.4.0",
        domain="protein",
        description=(
            "Runs HelixHub's native pure-Python sequence, optional structure, "
            "optional MSA conservation, and mutation intelligence engines in topological order."
        ),
        steps=[
            WorkflowStep(
                id="sequence_qc",
                name="Sequence Intelligence & Validation",
                executor="helix_native",
                handler="sequence_intelligence",
                description="Composition, Shannon entropy, hydropathy, motifs, and SHA-256 identity.",
            ),
            WorkflowStep(
                id="structure_inspect",
                name="Structure Quality & Contacts",
                executor="helix_native",
                handler="structure_intelligence",
                depends_on=["sequence_qc"],
                optional=True,
                description="PDB/mmCIF parsing, pLDDT vs experimental B-factor, chain-aware contacts.",
            ),
            WorkflowStep(
                id="evolution_conservation",
                name="MSA Conservation Analysis",
                executor="helix_native",
                handler="evolution_intelligence",
                depends_on=["sequence_qc"],
                optional=True,
                description="A3M/FASTA column entropy, conservation score, gap fraction, consensus.",
            ),
            WorkflowStep(
                id="mutation_analysis",
                name="Mutation Intelligence Synthesis",
                executor="helix_native",
                handler="mutation_intelligence",
                depends_on=["sequence_qc", "structure_inspect", "evolution_conservation"],
                optional=True,
                description="Deterministic deltas, motif changes, and optional structure/MSA context.",
            ),
        ],
    ),
    "long_read_assembly_qc_v1": WorkflowSpec(
        id="long_read_assembly_qc_v1",
        name="Long-Read Multi-Assembler & QC Blueprint",
        version="1.0.0",
        domain="genomics",
        description=(
            "Declarative multi-assembler -> polish -> quality-evaluation DAG blueprint "
            "inspired by streamlined long-read assembly pipelines. Requires external CLI tools "
            "in a dedicated HPC/worker container; never fabricated by the API."
        ),
        steps=[
            WorkflowStep(
                id="assemble_flye",
                name="De novo Assembly (Flye)",
                executor="external_cli",
                handler="flye",
                required_tools=["flye"],
            ),
            WorkflowStep(
                id="assemble_hifiasm",
                name="De novo Assembly (hifiasm)",
                executor="external_cli",
                handler="hifiasm",
                required_tools=["hifiasm"],
                optional=True,
            ),
            WorkflowStep(
                id="polish_racon",
                name="Consensus Polishing (minimap2 + racon)",
                executor="external_cli",
                handler="racon",
                depends_on=["assemble_flye"],
                required_tools=["minimap2", "racon"],
            ),
            WorkflowStep(
                id="qc_quast",
                name="Contiguity Metrics (QUAST)",
                executor="external_cli",
                handler="quast",
                depends_on=["polish_racon"],
                required_tools=["quast"],
            ),
            WorkflowStep(
                id="qc_busco",
                name="Completeness Metrics (BUSCO)",
                executor="external_cli",
                handler="busco",
                depends_on=["polish_racon"],
                required_tools=["busco"],
            ),
        ],
    ),
    "rnaseq_qc_v1": WorkflowSpec(
        id="rnaseq_qc_v1",
        name="RNA-seq QC & Alignment Blueprint",
        version="1.0.0",
        domain="transcriptomics",
        description=(
            "Declarative read-QC -> alignment -> BAM indexing DAG blueprint. "
            "Requires external bioinformatics binaries on a worker host."
        ),
        steps=[
            WorkflowStep(
                id="reads_qc",
                name="Read Quality Control (FastQC)",
                executor="external_cli",
                handler="fastqc",
                required_tools=["fastqc"],
            ),
            WorkflowStep(
                id="align_hisat2",
                name="Splice-Aware Alignment (HISAT2)",
                executor="external_cli",
                handler="hisat2",
                depends_on=["reads_qc"],
                required_tools=["hisat2"],
            ),
            WorkflowStep(
                id="sort_index_bam",
                name="Sort & Index Alignments (samtools)",
                executor="external_cli",
                handler="samtools",
                depends_on=["align_hisat2"],
                required_tools=["samtools"],
            ),
        ],
    ),
}


def list_workflow_templates() -> list[WorkflowSpec]:
    return list(TEMPLATES.values())


def get_workflow_template(template_id: str) -> WorkflowSpec | None:
    return TEMPLATES.get(template_id)
