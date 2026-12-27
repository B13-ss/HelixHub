"""Phase 1-6 v1.4.0 platform verification suite (runs with pytest or python3)."""

from __future__ import annotations

from app import __version__
from app.core.config import Settings
from app.domains.pangenome import analyze_pangenome_tsv, parse_gff_annotations
from app.domains.tools import probe_installed_tools
from app.model_runtime import (
    ModelRegistry,
    RuntimeModelSpec,
    build_provenance,
    detect_hardware,
)
from app.schemas.analysis import ProvenanceBlock
from app.services.catalog import _runtime_status_for
from app.storage.s3 import S3ArtifactStore
from app.workflows import (
    WorkflowSpec,
    WorkflowStep,
    WorkflowValidationError,
    execute_workflow,
    get_workflow_template,
    plan_workflow,
    validate_workflow,
)


def test_unified_version_and_provenance_default():
    assert __version__ == "1.5.2-alpha"
    prov = ProvenanceBlock(model_id="esm2-t6-8m")
    assert prov.model_revision == "unpinned"


def test_catalog_does_not_mislabel_vesm():
    status = _runtime_status_for({"model_id": "vesm-35m", "supported_tasks": ["protein_embedding"]})
    assert status == "weights_not_mounted"
    status_fold = _runtime_status_for({"model_id": "esmfold2", "supported_tasks": ["structure_prediction"]})
    assert status_fold == "weights_not_mounted"


def test_s3_keys_are_tenant_namespaced():
    key_a = S3ArtifactStore.scoped_artifact_key("embeddings", "a" * 64, "job-1", tenant_id="tenant-alpha")
    key_b = S3ArtifactStore.scoped_artifact_key("embeddings", "a" * 64, "job-1", tenant_id="tenant-beta")
    assert key_a.startswith("tenants/")
    assert key_b.startswith("tenants/")
    assert key_a != key_b

    st_a = S3ArtifactStore.structure_key("b" * 64, "pdb", tenant_id="tenant-alpha")
    st_b = S3ArtifactStore.structure_key("b" * 64, "pdb", tenant_id="tenant-beta")
    assert st_a != st_b and st_a.startswith("tenants/")


def test_production_config_rejects_wildcard_cors_and_default_s3():
    try:
        Settings(
            app_env="production",
            database_url="postgresql+asyncpg://u:p@db.internal:5432/helixhub",
            cors_origins="*",
            s3_access_key="real-key",
            s3_secret_key="real-secret",
        )
        raise AssertionError("Expected wildcard CORS rejection in production")
    except ValueError:
        pass

    try:
        Settings(
            app_env="production",
            database_url="postgresql+asyncpg://u:p@db.internal:5432/helixhub",
            cors_origins="https://helixhub.example",
            s3_access_key="minioadmin",
            s3_secret_key="minioadmin",
        )
        raise AssertionError("Expected default minioadmin rejection in production")
    except ValueError:
        pass


def test_model_runtime_hardware_and_registry():
    hw = detect_hardware()
    assert hw.cpu_count >= 1
    assert hw.recommended_device in ("cpu", "cuda", "mps")

    prov = build_provenance(
        model_id="test-model",
        evidence_category="deterministic_computation",
        input_sha256="0" * 64,
        limitations=["unit test"],
    )
    assert prov["model_revision"] == "unpinned"
    assert prov["evidence_category"] == "deterministic_computation"

    reg = ModelRegistry()
    spec = RuntimeModelSpec(
        model_id="unmounted-demo",
        name="Unmounted",
        family="plm",
        primary_task="protein_embedding",
        provider="Test",
        hf_repo_id="org/repo",
        revision_hash="a" * 40,
        parameter_count="1M",
        license="MIT",
        supported_tasks=("protein_embedding",),
        hardware_requirements="CPU",
        description="Test spec",
        adapter_key=None,
    )
    reg.register_spec(spec)
    assert spec.revision_pinned is True
    assert reg.resolve_runtime_status(spec) == "weights_not_mounted"
    assert len(reg.list_models(task="protein_embedding")) == 1
    assert reg.list_models(task="structure_prediction") == []


def test_workflow_dag_validation_and_native_execution():
    # Cycle detection
    cyc = WorkflowSpec(
        id="cycle-test",
        name="Cycle",
        steps=[
            WorkflowStep(id="a", name="A", handler="h", depends_on=["b"]),
            WorkflowStep(id="b", name="B", handler="h", depends_on=["a"]),
        ],
    )
    try:
        validate_workflow(cyc)
        raise AssertionError("Expected cycle WorkflowValidationError")
    except WorkflowValidationError:
        pass

    # Missing dependency detection
    bad_dep = WorkflowSpec(
        id="missing-dep",
        name="Bad",
        steps=[WorkflowStep(id="a", name="A", handler="h", depends_on=["ghost"])],
    )
    try:
        validate_workflow(bad_dep)
        raise AssertionError("Expected missing-dep WorkflowValidationError")
    except WorkflowValidationError:
        pass

    # Native end-to-end execution of protein_intelligence_v1
    tpl = get_workflow_template("protein_intelligence_v1")
    assert tpl is not None
    res = execute_workflow(
        tpl,
        {
            "sequence": "MKWVTFISLLFLFSSAYSRGVFRRDAHKSEVAHRFKDLGEENFKALVLIAFAQYLQQCPFEDHVKLVNEVTEFAKTCVADESAENCDKSLHTLFGDKLCTVATLRETYGEMADCCAKQEPERNECFLQHKDDNPNLPRLVRPEVDVMCTAFHDNEETFLKKYLYEIARRHPYFYAPELLFFAKRYKAAFTECCQAADKAACLLPKLDELRDEGKASSAK",
            "mutations": ["R19W"],
        },
    )
    assert res.status == "completed"
    by_id = {s.step_id: s for s in res.steps}
    assert by_id["sequence_qc"].status == "completed"
    assert by_id["mutation_analysis"].status == "completed"
    assert by_id["structure_inspect"].status == "skipped"

    # External CLI blueprint must NOT fabricate outputs
    lr = get_workflow_template("long_read_assembly_qc_v1")
    assert lr is not None
    plan = plan_workflow(lr)
    assert plan.status in ("planned", "blocked_missing_tools")


def test_pangenome_tsv_and_gff_analytics():
    tsv = "\n".join(
        [
            "#Chromosome\tFeatureStart\tFeatureStop\tSequence_IUPAC_Plus\tSimilarBlocks\tFunction\tG1\tG2\tG3\tG4",
            "chr1\t0\t100\tACGT\t.\tcore_fn\t1\t1\t1\t1",
            "chr1\t100\t250\tACGTACGT\tchr2:10:90;chr3:5:80\tacc_fn\t1\t1\t0\t0",
            "chr1\t250\t300\tTTAA\t.\tsingle_fn\t0\t0\t0\t1",
        ]
    )
    gff = "\n".join(
        [
            "##gff-version 3",
            "chr1\tmaker\tgene\t1\t150\t.\t+\t.\tID=g1;Name=GeneOne",
            "chr1\tmaker\tmRNA\t1\t150\t.\t+\t.\tID=m1;Parent=g1",
        ]
    )
    report = analyze_pangenome_tsv(tsv, gff_text=gff, core_threshold=0.95)
    assert report["summary"]["total_blocks"] == 3
    assert report["summary"]["total_span_bp"] == 300
    assert report["summary"]["core_blocks"] == 1
    assert report["summary"]["accessory_blocks"] == 1
    assert report["summary"]["singleton_blocks"] == 1
    assert report["annotations_count"] == 2
    assert report["blocks"][1]["similar_blocks_count"] == 2
    assert len(parse_gff_annotations(gff)) == 2


def test_tools_probe_honest_structure():
    probe = probe_installed_tools()
    assert probe["total_tracked"] >= 10
    assert 0 <= probe["installed_count"] <= probe["total_tracked"]
    assert all("installed" in item and "path" in item for item in probe["items"])


if __name__ == "__main__":
    tests = [v for k, v in list(globals().items()) if k.startswith("test_") and callable(v)]
    for t in tests:
        t()
        print(f"PASS {t.__name__}")
    print(f"\nALL {len(tests)}/{len(tests)} v1.4.0 PLATFORM TESTS PASSED.")
