from __future__ import annotations

from collections import defaultdict
from typing import Sequence

import numpy as np

from app.training.schemas import SplitConfig


def split_indices(
    rows: Sequence[dict],
    targets: np.ndarray,
    task: str,
    config: SplitConfig,
) -> dict[str, list[int]]:
    if config.strategy == "group":
        if not config.group_column:
            raise ValueError("group_column is required for group split.")
        groups: dict[str, list[int]] = defaultdict(list)
        for index, row in enumerate(rows):
            value = row.get(config.group_column)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(
                    f"Every row must have a non-empty {config.group_column} for group split."
                )
            groups[value].append(index)
        rng = np.random.default_rng(config.seed)
        keys = sorted(groups)
        rng.shuffle(keys)
        test_goal = max(1, round(len(rows) * config.test_fraction))
        val_goal = max(1, round(len(rows) * config.validation_fraction))
        partitions: list[list[int]] = [[], [], []]
        for key in keys:
            group_indices = groups[key]
            destination = (
                0 if len(partitions[0]) < test_goal else 1 if len(partitions[1]) < val_goal else 2
            )
            partitions[destination].extend(group_indices)
        if any(not part for part in partitions):
            raise ValueError("Group split needs at least three distinct groups.")
        test, validation, train = partitions
    else:
        rng = np.random.default_rng(config.seed)
        if task == "classification":
            buckets: dict[str, list[int]] = defaultdict(list)
            for idx, target in enumerate(targets):
                buckets[str(int(target))].append(idx)
            test, validation, train = [], [], []
            for label in sorted(buckets):
                group = np.asarray(buckets[label], dtype=int)
                rng.shuffle(group)
                n_test = max(1, int(round(len(group) * config.test_fraction)))
                n_val = max(1, int(round(len(group) * config.validation_fraction)))
                if len(group) < 3:
                    raise ValueError(
                        "Each classification class needs at least three examples for stratified split."
                    )
                test.extend(group[:n_test].tolist())
                validation.extend(group[n_test : n_test + n_val].tolist())
                train.extend(group[n_test + n_val :].tolist())
        else:
            edges = np.unique(np.quantile(targets, np.linspace(0, 1, config.regression_bins + 1)))
            bins = np.digitize(targets, edges[1:-1], right=True)
            test, validation, train = [], [], []
            for bin_id in sorted(set(bins.tolist())):
                group = np.flatnonzero(bins == bin_id)
                rng.shuffle(group)
                if len(group) >= 3:
                    n_test = max(1, int(round(len(group) * config.test_fraction)))
                    n_val = max(1, int(round(len(group) * config.validation_fraction)))
                else:
                    n_test = 0
                    n_val = 0
                test.extend(group[:n_test].tolist())
                validation.extend(group[n_test : n_test + n_val].tolist())
                train.extend(group[n_test + n_val :].tolist())
            if not train or not validation or not test:
                indices = np.arange(len(rows))
                rng.shuffle(indices)
                n_test = max(1, int(round(len(indices) * config.test_fraction)))
                n_validation = max(1, int(round(len(indices) * config.validation_fraction)))
                test = indices[:n_test].tolist()
                validation = indices[n_test : n_test + n_validation].tolist()
                train = indices[n_test + n_validation :].tolist()
    if not train or not validation or not test:
        raise ValueError("Split produced an empty train, validation, or test partition.")
    return {"train": sorted(train), "validation": sorted(validation), "test": sorted(test)}
