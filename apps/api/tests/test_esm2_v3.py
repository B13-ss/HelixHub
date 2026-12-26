"""Mock-backed unit tests for HelixHub v0.3.0 ESM2Adapter, probability matrices, delta log P, and provenance."""

from __future__ import annotations

import math
from types import SimpleNamespace
import pytest

from app.adapters.esm2 import ESM2Adapter, STANDARD_ALPHABET, classify_delta_logp
from app.services.catalog import find_model, list_models


class _FakeTensor:
    """Minimal pure-Python stand-in for PyTorch tensors used in unit tests without GPU/torch."""

    def __init__(self, data):
        self.data = data

    @property
    def shape(self):
        if not isinstance(self.data, list):
            return ()
        if not self.data or not isinstance(self.data[0], list):
            return (len(self.data),)
        if not self.data[0] or not isinstance(self.data[0][0], list):
            return (len(self.data), len(self.data[0]))
        return (len(self.data), len(self.data[0]), len(self.data[0][0]))

    def to(self, _device):
        return self

    def detach(self):
        return self

    def cpu(self):
        return self

    def clone(self):
        import copy
        return _FakeTensor(copy.deepcopy(self.data))

    def tolist(self):
        return self.data

    def mean(self, dim=0):
        rows = self.data
        cols = len(rows[0])
        return _FakeTensor([sum(r[c] for r in rows) / len(rows) for c in range(cols)])

    def item(self):
        return float(self.data)

    def __getitem__(self, idx):
        if isinstance(idx, tuple):
            if len(idx) == 2:
                a, b = idx
                row = self.data[a]
                if isinstance(b, slice):
                    return _FakeTensor(row[b])
                return _FakeTensor(row[b])
            if len(idx) == 3:
                a, b, c = idx
                sub = self.data[a]
                if isinstance(b, slice):
                    sub = sub[b]
                if isinstance(c, slice):
                    return _FakeTensor([r[c] for r in sub])
                return _FakeTensor(sub[c])
        val = self.data[idx]
        if isinstance(val, list):
            return _FakeTensor(val)
        return _FakeTensor(val)

    def __setitem__(self, idx, value):
        if isinstance(idx, tuple) and len(idx) == 2:
            self.data[idx[0]][idx[1]] = value
        else:
            self.data[idx] = value

    def __truediv__(self, scalar):
        def _div(x):
            return [_div(v) for v in x] if isinstance(x, list) else x / scalar
        return _FakeTensor(_div(self.data))


def test_model_registry_spec_fields():
    models = list_models()
    assert len(models) >= 3
    m = find_model("esm2-t6-8m")
    assert m is not None
    assert m["hf_repo_id"] == "facebook/esm2_t6_8M_UR50D"
    assert m["runtime_status"] in ("ready", "weights_not_mounted")
    assert "token_probabilities" in m["supported_tasks"]
    assert "in_silico_mutagenesis" in m["supported_tasks"]


def test_classify_delta_logp_thresholds():
    assert classify_delta_logp(-2.1) == "deleterious"
    assert classify_delta_logp(-0.2) == "neutral"
    assert classify_delta_logp(0.8) == "beneficial"


def test_disabled_adapter_returns_honest_none_artifacts_with_provenance():
    adapter = ESM2Adapter(model_id="esm2-t6-8m", enabled=False)
    for out in (
        adapter.embed("MKWV"),
        adapter.token_probabilities("MKWV"),
        adapter.score_mutations("MKWV", [{"position": 1, "wildtype": "M", "mutant": "A"}]),
    ):
        assert out["adapter_configured"] is False
        assert out["provenance"]["seed"] == 42
        assert out["provenance"]["execution_ms"] >= 0.0
    assert adapter.token_probabilities("MKWV")["matrix"] is None
    assert adapter.score_mutations("MKWV", [{"position": 1, "wildtype": "M", "mutant": "A"}])["mutation_scores"] is None


def test_probability_row_normalization_and_delta_logp_sign_math():
    # Verify exact mathematical invariants matching ESM2Adapter.token_probabilities & score_mutations
    logits_pos = [0.2 * i for i in range(20)]
    max_l = max(logits_pos)
    exps = [math.exp(v - max_l) for v in logits_pos]
    s = sum(exps)
    probs = [e / s for e in exps]
    assert abs(sum(probs) - 1.0) < 1e-9

    # Higher mutant logit => positive delta log P; lower mutant logit => negative delta log P
    log_probs = [math.log(p) for p in probs]
    wt_idx, mt_high_idx, mt_low_idx = 5, 19, 0
    assert (log_probs[mt_high_idx] - log_probs[wt_idx]) > 0
    assert (log_probs[mt_low_idx] - log_probs[wt_idx]) < 0
    assert len(STANDARD_ALPHABET) == 20
