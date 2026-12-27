from __future__ import annotations

from typing import Any

import numpy as np

from app.training.schemas import TrainingConfig


def _log_loss(y: np.ndarray, probability: np.ndarray) -> float:
    clipped = np.clip(probability, 1e-12, 1.0 - 1e-12)
    return float(-np.mean(y * np.log(clipped) + (1.0 - y) * np.log(1.0 - clipped)))


def _rank(values: np.ndarray) -> np.ndarray:
    order = np.argsort(values, kind="mergesort")
    ranks = np.empty(len(values), dtype=np.float64)
    i = 0
    while i < len(order):
        j = i + 1
        while j < len(order) and values[order[j]] == values[order[i]]:
            j += 1
        ranks[order[i:j]] = (i + j - 1) / 2.0
        i = j
    return ranks


def _correlation(left: np.ndarray, right: np.ndarray) -> float | None:
    if len(left) < 2 or np.std(left) == 0 or np.std(right) == 0:
        return None
    return float(np.corrcoef(left, right)[0, 1])


def _auc(y: np.ndarray, probability: np.ndarray) -> float | None:
    positives = int(np.sum(y == 1))
    negatives = len(y) - positives
    if positives == 0 or negatives == 0:
        return None
    ranks = _rank(probability)
    return float(
        (np.sum(ranks[y == 1]) - positives * (positives - 1) / 2) / (positives * negatives)
    )


def _regression_metrics(y: np.ndarray, prediction: np.ndarray) -> dict[str, float | None]:
    residual = prediction - y
    return {
        "mae": float(np.mean(np.abs(residual))),
        "rmse": float(np.sqrt(np.mean(residual**2))),
        "pearson": _correlation(y, prediction),
        "spearman": _correlation(_rank(y), _rank(prediction)),
    }


def _classification_metrics(y: np.ndarray, probability: np.ndarray) -> dict[str, float | None]:
    predicted = (probability >= 0.5).astype(np.int64)
    tp = int(np.sum((y == 1) & (predicted == 1)))
    tn = int(np.sum((y == 0) & (predicted == 0)))
    fp = int(np.sum((y == 0) & (predicted == 1)))
    fn = int(np.sum((y == 1) & (predicted == 0)))
    denominator = np.sqrt((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn))
    return {
        "auroc": _auc(y, probability),
        "f1": float(2 * tp / max(2 * tp + fp + fn, 1)),
        "mcc": float((tp * tn - fp * fn) / denominator) if denominator else 0.0,
        "accuracy": float((tp + tn) / len(y)),
    }


def _sigmoid(values: np.ndarray) -> np.ndarray:
    clipped = np.clip(values, -40, 40)
    return 1.0 / (1.0 + np.exp(-clipped))


def train(
    features: np.ndarray,
    targets: np.ndarray,
    split_indices: dict[str, list[int]],
    config: TrainingConfig,
    feature_names: list[str],
) -> dict[str, Any]:
    train_idx = np.asarray(split_indices["train"], dtype=np.int64)
    validation_idx = np.asarray(split_indices["validation"], dtype=np.int64)
    test_idx = np.asarray(split_indices["test"], dtype=np.int64)
    x_train, x_val, x_test = features[train_idx], features[validation_idx], features[test_idx]
    y_train, y_val, y_test = targets[train_idx], targets[validation_idx], targets[test_idx]
    mean = np.mean(x_train, axis=0)
    scale = np.std(x_train, axis=0)
    scale[scale == 0] = 1.0
    x_train = (x_train - mean) / scale
    x_val = (x_val - mean) / scale
    x_test = (x_test - mean) / scale
    history: list[dict[str, float | int]] = []

    if config.task == "regression":
        design = np.column_stack((x_train, np.ones(len(x_train))))
        penalty = np.eye(design.shape[1]) * config.l2
        penalty[-1, -1] = 0.0
        coefficients = np.linalg.solve(design.T @ design + penalty, design.T @ y_train)
        weights = coefficients[:-1]
        bias = float(coefficients[-1])

        def raw_predict(x: np.ndarray) -> np.ndarray:
            return x @ weights + bias

        train_loss = float(np.mean((raw_predict(x_train) - y_train) ** 2))
        val_loss = float(np.mean((raw_predict(x_val) - y_val) ** 2))
        history.append({"epoch": 1, "train_loss": train_loss, "validation_loss": val_loss})
        predict = raw_predict
    else:
        if set(np.unique(y_train).tolist()) != {0.0, 1.0}:
            raise ValueError("Classification training partition must contain both classes 0 and 1.")
        weights = np.zeros(x_train.shape[1], dtype=np.float64)
        bias = 0.0
        for epoch in range(1, config.epochs + 1):
            train_probability = _sigmoid(x_train @ weights + bias)
            grad_weights = (
                x_train.T @ (train_probability - y_train) / len(y_train) + config.l2 * weights
            )
            grad_bias = float(np.mean(train_probability - y_train))
            weights -= config.learning_rate * grad_weights
            bias -= config.learning_rate * grad_bias
            train_loss = _log_loss(y_train, _sigmoid(x_train @ weights + bias))
            validation_loss = _log_loss(y_val, _sigmoid(x_val @ weights + bias))
            history.append(
                {"epoch": epoch, "train_loss": train_loss, "validation_loss": validation_loss}
            )

        def predict(x: np.ndarray) -> np.ndarray:
            return _sigmoid(x @ weights + bias)

    metric_function = (
        _regression_metrics if config.task == "regression" else _classification_metrics
    )
    predictions = {
        "train": predict(x_train),
        "validation": predict(x_val),
        "test": predict(x_test),
    }
    labels = {"train": y_train, "validation": y_val, "test": y_test}
    metrics = {name: metric_function(labels[name], predictions[name]) for name in labels}
    if config.task == "regression":
        baseline_value = float(np.mean(y_train))
        baseline_prediction = np.full(len(y_test), baseline_value, dtype=np.float64)
        baseline_metrics = _regression_metrics(y_test, baseline_prediction)
    else:
        baseline_value = float(np.mean(y_train) >= 0.5)
        baseline_prediction = np.full(len(y_test), baseline_value, dtype=np.float64)
        baseline_metrics = _classification_metrics(y_test, baseline_prediction)
    metrics["test_baseline"] = baseline_metrics
    metrics["split_rows"] = {key: len(value) for key, value in split_indices.items()}
    return {
        "trainer_id": "ridge_cpu",
        "task": config.task,
        "feature_names": feature_names,
        "weights": weights.tolist(),
        "bias": bias,
        "feature_mean": mean.tolist(),
        "feature_scale": scale.tolist(),
        "training_feature_min": np.min(features[train_idx], axis=0).tolist(),
        "training_feature_max": np.max(features[train_idx], axis=0).tolist(),
        "baseline_value": baseline_value,
        "history": history,
        "metrics": metrics,
        "dataset_rows": len(features),
        "limitations": [
            "Small tabular CPU model; performance is dataset- and split-specific.",
            "Held-out evaluation is not external validation or experimental evidence.",
            "Out-of-distribution warnings are feature-range heuristics, not calibrated uncertainty.",
        ],
    }


def predict(model: dict[str, Any], features: np.ndarray) -> np.ndarray:
    mean = np.asarray(model["feature_mean"], dtype=np.float64)
    scale = np.asarray(model["feature_scale"], dtype=np.float64)
    weights = np.asarray(model["weights"], dtype=np.float64)
    normalized = (features - mean) / scale
    output = normalized @ weights + float(model["bias"])
    if model["task"] == "classification":
        return _sigmoid(output)
    return output
