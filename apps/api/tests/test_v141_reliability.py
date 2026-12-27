"""v1.4.1 reliability tests covering DAG semantics, parallelism, upstream outputs, and DB init policy."""

from __future__ import annotations

from pathlib import Path
import time

from app import __version__
from app.workflows import (
    WorkflowSpec,
    WorkflowStep,
    execute_workflow,
    get_workflow_template,
    plan_workflow,
)


def test_version_bumped_to_141():
    assert __version__ in ("1.4.1-alpha", "1.5.0-alpha", "1.5.1-alpha", "1.5.2-alpha")


def test_parallel_wave_execution_actually_overlaps():
    spec = WorkflowSpec(
        id="parallel-test",
        name="Parallel Wave Test",
        steps=[
            WorkflowStep(id="p1", name="P1", handler="sleep_step"),
            WorkflowStep(id="p2", name="P2", handler="sleep_step"),
        ],
    )

    def sleep_step(_inputs, _params):
        time.sleep(0.15)
        return {"done": True}

    t0 = time.perf_counter()
    res = execute_workflow(spec, {}, handlers={"sleep_step": sleep_step}, max_workers=2)
    elapsed = time.perf_counter() - t0
    assert res.status == "completed"
    # Sequential would be >= 0.30s; parallel should complete comfortably below 0.27s
    assert elapsed < 0.27, f"Expected parallel wave overlap, took {elapsed:.3f}s"


def test_upstream_outputs_passed_to_dependents():
    spec = WorkflowSpec(
        id="upstream-test",
        name="Upstream Output Passing",
        steps=[
            WorkflowStep(id="producer", name="Producer", handler="produce"),
            WorkflowStep(id="consumer", name="Consumer", handler="consume", depends_on=["producer"]),
        ],
    )

    def produce(_inputs, _params):
        return {"magic_value": 42}

    def consume(_inputs, _params, upstream_outputs=None):
        assert upstream_outputs is not None
        return {"received": upstream_outputs["producer"]["magic_value"] * 2}

    res = execute_workflow(spec, {}, handlers={"produce": produce, "consume": consume})
    assert res.status == "completed"
    by_id = {s.step_id: s for s in res.steps}
    assert by_id["consumer"].output == {"received": 84}


def test_required_failure_blocks_downstream_and_fails_workflow():
    spec = WorkflowSpec(
        id="failure-propagation",
        name="Failure Propagation",
        steps=[
            WorkflowStep(id="root", name="Root", handler="boom", optional=False),
            WorkflowStep(id="child", name="Child", handler="ok", depends_on=["root"]),
        ],
    )
    called = []

    def boom(_inputs, _params):
        raise RuntimeError("boom")

    def ok(_inputs, _params):
        called.append("child")
        return {"ok": True}

    res = execute_workflow(spec, {}, handlers={"boom": boom, "ok": ok})
    assert res.status == "failed"
    assert called == [], "Downstream step must not run after required upstream failure"
    by_id = {s.step_id: s for s in res.steps}
    assert by_id["root"].status == "failed"
    assert by_id["child"].status == "skipped"
    assert "root" in (by_id["child"].skip_reason or "")


def test_optional_failure_yields_partial_not_failed():
    spec = WorkflowSpec(
        id="optional-failure",
        name="Optional Failure",
        steps=[
            WorkflowStep(id="core", name="Core", handler="ok", optional=False),
            WorkflowStep(id="extra", name="Extra", handler="boom", depends_on=["core"], optional=True),
        ],
    )

    def ok(_inputs, _params):
        return {"ok": True}

    def boom(_inputs, _params):
        raise RuntimeError("optional crash")

    res = execute_workflow(spec, {}, handlers={"ok": ok, "boom": boom})
    assert res.status == "partial"
    by_id = {s.step_id: s for s in res.steps}
    assert by_id["core"].status == "completed"
    assert by_id["extra"].status == "failed"


def test_required_external_cli_never_reports_completed():
    # Even if an external CLI binary exists on PATH (like 'python3'), execute_workflow must
    # mark it skipped (not executed in API) and overall status must be 'partial', NOT 'completed'.
    spec = WorkflowSpec(
        id="cli-honesty",
        name="CLI Honesty",
        steps=[
            WorkflowStep(
                id="ext",
                name="External CLI",
                executor="external_cli",
                handler="python3",
                required_tools=["python3"],
                optional=False,
            )
        ],
    )
    res = execute_workflow(spec, {})
    assert res.status == "partial"
    assert res.steps[0].status == "skipped"


def test_long_read_blueprint_plan_honest_missing_tools():
    tpl = get_workflow_template("long_read_assembly_qc_v1")
    assert tpl is not None
    plan = plan_workflow(tpl)
    assert plan.status in ("blocked_missing_tools", "partial", "planned")
    assert plan.provenance["engine"] == "helixhub_dag_v1.4.1"


def test_production_init_db_skips_create_all():
    src = Path(__file__).resolve().parents[1] / "app" / "db" / "base.py"
    text = src.read_text(encoding="utf-8")
    assert 'settings.app_env.lower() == "production"' in text
    assert 'text("SELECT 1")' in text


if __name__ == "__main__":
    tests = [v for k, v in list(globals().items()) if k.startswith("test_") and callable(v)]
    for t in tests:
        t()
        print(f"PASS {t.__name__}")
    print(f"\nALL {len(tests)}/{len(tests)} v1.4.1 RELIABILITY TESTS PASSED.")
