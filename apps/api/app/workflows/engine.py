"""Pure-Python DAG validator, parallel-wave executor, and honest status reporter (v1.4.1)."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import inspect
import shutil
import time
from typing import Any, Callable

from .schema import StepExecutionRecord, WorkflowRunResult, WorkflowSpec, WorkflowStep


class WorkflowValidationError(ValueError):
    """Raised when a workflow DAG has duplicate IDs, missing dependencies, or cycles."""


def validate_workflow(spec: WorkflowSpec) -> list[list[str]]:
    """Validate DAG integrity and return parallelizable execution waves (topological layers)."""
    step_map: dict[str, WorkflowStep] = {}
    for step in spec.steps:
        if step.id in step_map:
            raise WorkflowValidationError(f"Duplicate step id: '{step.id}'")
        step_map[step.id] = step

    for step in spec.steps:
        for dep in step.depends_on:
            if dep == step.id:
                raise WorkflowValidationError(f"Step '{step.id}' cannot depend on itself.")
            if dep not in step_map:
                raise WorkflowValidationError(
                    f"Step '{step.id}' depends on unknown step '{dep}'."
                )

    remaining: dict[str, set[str]] = {
        step.id: set(step.depends_on) for step in spec.steps
    }
    waves: list[list[str]] = []
    while remaining:
        ready = sorted(step_id for step_id, deps in remaining.items() if not deps)
        if not ready:
            cycle_nodes = ", ".join(sorted(remaining))
            raise WorkflowValidationError(
                f"Workflow DAG contains a dependency cycle involving: {cycle_nodes}"
            )
        waves.append(ready)
        ready_set = set(ready)
        for step_id in ready:
            del remaining[step_id]
        for deps in remaining.values():
            deps -= ready_set
    return waves


def find_missing_tools(step: WorkflowStep) -> list[str]:
    return [tool for tool in step.required_tools if shutil.which(tool) is None]


def plan_workflow(spec: WorkflowSpec) -> WorkflowRunResult:
    """Validate a DAG and inspect host tool availability without executing steps."""
    waves = validate_workflow(spec)
    step_map = {s.id: s for s in spec.steps}
    records: list[StepExecutionRecord] = []
    all_missing: set[str] = set()
    required_blocked = False

    for wave_idx, step_ids in enumerate(waves):
        for sid in step_ids:
            step = step_map[sid]
            missing = find_missing_tools(step)
            all_missing.update(missing)
            if missing and not step.optional:
                required_blocked = True
            status = "blocked_missing_tools" if missing else "planned"
            records.append(
                StepExecutionRecord(
                    step_id=step.id,
                    name=step.name,
                    executor=step.executor,
                    optional=step.optional,
                    status=status,
                    wave=wave_idx,
                    upstream_step_ids=list(step.depends_on),
                    missing_tools=missing,
                )
            )

    if required_blocked:
        overall = "blocked_missing_tools"
    elif all_missing:
        overall = "partial"
    else:
        overall = "planned"

    return WorkflowRunResult(
        workflow_id=spec.id,
        workflow_version=spec.version,
        status=overall,  # type: ignore[arg-type]
        executed_at_utc=datetime.now(timezone.utc).isoformat(),
        waves=waves,
        steps=records,
        missing_tools=sorted(all_missing),
        provenance={
            "engine": "helixhub_dag_v1.4.1",
            "execution_mode": "dry_run_plan",
        },
    )


def _call_handler(
    handler: Callable[..., dict[str, Any]],
    inputs: dict[str, Any],
    params: dict[str, Any],
    upstream_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Invoke handler passing structured upstream_outputs when supported (backward compatible)."""
    sig = inspect.signature(handler)
    positional = [
        p
        for p in sig.parameters.values()
        if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
    ]
    has_varargs = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in sig.parameters.values())
    has_varkw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())

    if "upstream_outputs" in sig.parameters or has_varkw:
        return handler(inputs, params, upstream_outputs=upstream_outputs)
    if len(positional) >= 3 or has_varargs:
        return handler(inputs, params, upstream_outputs)
    return handler(inputs, params)


def _default_native_handlers() -> dict[str, Callable[..., dict[str, Any]]]:
    """Lazy-bind native pure-Python HelixHub handlers so tests stay decoupled."""
    from app.services.evolution_intelligence import analyze_msa_conservation
    from app.services.mutation_intelligence import analyze_mutations
    from app.services.sequence_intelligence import analyze_sequence_intelligence
    from app.services.structure_intelligence import inspect_pdb_structure

    def handle_sequence(
        inputs: dict[str, Any],
        params: dict[str, Any],
        upstream_outputs: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        del upstream_outputs
        seq = str(inputs.get("sequence") or "")
        if not seq:
            raise ValueError("Input 'sequence' is required for sequence_intelligence.")
        return analyze_sequence_intelligence(seq, window=int(params.get("window", 9)))

    def handle_structure(
        inputs: dict[str, Any],
        params: dict[str, Any],
        upstream_outputs: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        del upstream_outputs
        text = inputs.get("structure_text")
        if not text:
            return {"skipped": True, "reason": "No structure_text supplied."}
        return inspect_pdb_structure(
            str(text),
            focus_chain=inputs.get("focus_chain"),
            bfactor_mode=str(params.get("bfactor_mode", "auto")),
        )

    def handle_evolution(
        inputs: dict[str, Any],
        _params: dict[str, Any],
        upstream_outputs: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        del upstream_outputs
        msa = inputs.get("msa_text")
        if not msa:
            return {"skipped": True, "reason": "No msa_text supplied."}
        return analyze_msa_conservation(str(msa))

    def handle_mutation(
        inputs: dict[str, Any],
        _params: dict[str, Any],
        upstream_outputs: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        muts = inputs.get("mutations")
        seq = str(inputs.get("sequence") or "")
        if not muts:
            return {"skipped": True, "reason": "No mutations supplied."}
        report = analyze_mutations(
            seq,
            muts,
            structure_text=inputs.get("structure_text"),
            focus_chain=inputs.get("focus_chain"),
            msa_text=inputs.get("msa_text"),
            enable_neural=False,
        )
        if upstream_outputs:
            report["upstream_steps_consumed"] = sorted(upstream_outputs.keys())
        return report

    return {
        "sequence_intelligence": handle_sequence,
        "structure_intelligence": handle_structure,
        "evolution_intelligence": handle_evolution,
        "mutation_intelligence": handle_mutation,
    }


def _run_single_step(
    step: WorkflowStep,
    wave_idx: int,
    inputs: dict[str, Any],
    upstream_records: dict[str, StepExecutionRecord],
    active_handlers: dict[str, Callable[..., dict[str, Any]]],
) -> StepExecutionRecord:
    # 1. Enforce upstream dependency semantics: required upstream failures block dependents.
    failed_required_deps = [
        dep_id
        for dep_id in step.depends_on
        if not upstream_records[dep_id].optional
        and upstream_records[dep_id].status in ("failed", "blocked_missing_tools")
    ]
    if failed_required_deps:
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="skipped",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            skip_reason=f"Required upstream step(s) did not succeed: {', '.join(failed_required_deps)}",
        )

    # 2. Honest external CLI / missing tool gating.
    missing = find_missing_tools(step)
    if missing:
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="blocked_missing_tools",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            missing_tools=missing,
            skip_reason="Required external CLI tool(s) are not installed on PATH.",
        )

    if step.executor == "external_cli":
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="skipped",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            skip_reason=(
                "External CLI execution is disabled in the API process; "
                "run via an isolated worker container."
            ),
        )

    # 3. Execute native step with structured upstream outputs.
    handler = active_handlers.get(step.handler)
    if handler is None:
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="failed",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            error=f"Unknown native workflow handler: '{step.handler}'",
        )

    upstream_outputs = {
        dep_id: upstream_records[dep_id].output
        for dep_id in step.depends_on
        if upstream_records[dep_id].status == "completed"
        and upstream_records[dep_id].output is not None
    }
    t0 = time.perf_counter()
    try:
        out = _call_handler(handler, inputs, step.params, upstream_outputs)
        duration = round((time.perf_counter() - t0) * 1000.0, 2)
        if isinstance(out, dict) and out.get("skipped"):
            return StepExecutionRecord(
                step_id=step.id,
                name=step.name,
                executor=step.executor,
                optional=step.optional,
                status="skipped",
                wave=wave_idx,
                upstream_step_ids=list(step.depends_on),
                skip_reason=str(out.get("reason") or "Step skipped by handler."),
                output=out,
                duration_ms=duration,
            )
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="completed",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            output=out,
            duration_ms=duration,
        )
    except Exception as exc:
        return StepExecutionRecord(
            step_id=step.id,
            name=step.name,
            executor=step.executor,
            optional=step.optional,
            status="failed",
            wave=wave_idx,
            upstream_step_ids=list(step.depends_on),
            error=f"{type(exc).__name__}: {exc}",
            duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
        )


def execute_workflow(
    spec: WorkflowSpec,
    inputs: dict[str, Any],
    *,
    handlers: dict[str, Callable[..., dict[str, Any]]] | None = None,
    max_workers: int = 4,
) -> WorkflowRunResult:
    """Execute DAG waves in parallel, propagate upstream outputs, and enforce optional semantics.

    Status rules:
    - 'failed': at least one required step failed.
    - 'blocked_missing_tools': no required failure, but at least one required step lacks CLI tools.
    - 'partial': no required failure/missing tool, but at least one required external_cli step was
      skipped OR an optional step failed/blocked.
    - 'completed': all required steps executed and completed honestly (optional steps may be skipped
      only when inputs were simply not supplied).
    """
    waves = validate_workflow(spec)
    step_map = {s.id: s for s in spec.steps}
    active_handlers = handlers if handlers is not None else _default_native_handlers()
    worker_limit = max(1, min(int(max_workers), 16))

    completed_records: dict[str, StepExecutionRecord] = {}
    ordered_records: list[StepExecutionRecord] = []

    for wave_idx, step_ids in enumerate(waves):
        wave_steps = [step_map[sid] for sid in step_ids]
        wave_results: dict[str, StepExecutionRecord] = {}
        if len(wave_steps) == 1 or worker_limit == 1:
            for step in wave_steps:
                wave_results[step.id] = _run_single_step(
                    step, wave_idx, inputs, completed_records, active_handlers
                )
        else:
            with ThreadPoolExecutor(max_workers=min(worker_limit, len(wave_steps))) as pool:
                future_map = {
                    pool.submit(
                        _run_single_step,
                        step,
                        wave_idx,
                        inputs,
                        completed_records,
                        active_handlers,
                    ): step.id
                    for step in wave_steps
                }
                for fut in as_completed(future_map):
                    rec = fut.result()
                    wave_results[rec.step_id] = rec

        for sid in step_ids:
            rec = wave_results[sid]
            completed_records[sid] = rec
            ordered_records.append(rec)

    missing_tools_all = sorted(
        {tool for rec in ordered_records for tool in rec.missing_tools}
    )
    required_failed = any(not r.optional and r.status == "failed" for r in ordered_records)
    required_blocked = any(
        not r.optional and r.status == "blocked_missing_tools" for r in ordered_records
    )
    required_skipped = any(not r.optional and r.status == "skipped" for r in ordered_records)
    optional_problem = any(
        r.optional and r.status in ("failed", "blocked_missing_tools") for r in ordered_records
    )

    if required_failed:
        overall = "failed"
    elif required_blocked:
        overall = "blocked_missing_tools"
    elif required_skipped or optional_problem:
        overall = "partial"
    else:
        overall = "completed"

    return WorkflowRunResult(
        workflow_id=spec.id,
        workflow_version=spec.version,
        status=overall,  # type: ignore[arg-type]
        executed_at_utc=datetime.now(timezone.utc).isoformat(),
        waves=waves,
        steps=ordered_records,
        missing_tools=missing_tools_all,
        provenance={
            "engine": "helixhub_dag_v1.4.1",
            "execution_mode": "parallel_native_cpu",
            "max_workers": worker_limit,
        },
    )
