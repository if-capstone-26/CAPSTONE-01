"""Reproducible dummy banking dataset generator (DPK, loan, financial ratios)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from . import config as cfg
from .dpk import generate_dpk
from .hierarchy import build_dates, build_hierarchy
from .loan import generate_loan
from .ratio import generate_ratio

# Order matters: all generators share one RNG stream, so reordering changes the output.
GENERATORS = (generate_dpk, generate_loan, generate_ratio)


def generate_all(seed: int = cfg.SEED) -> dict[str, pd.DataFrame]:
    """Every dataset keyed by its path relative to the data directory."""
    rng = np.random.RandomState(seed)
    offices = build_hierarchy()
    dates = build_dates()
    datasets: dict[str, pd.DataFrame] = {}
    for generate in GENERATORS:
        datasets.update(generate(offices, dates, rng))
    return datasets


def write_datasets(datasets: dict[str, pd.DataFrame], output_dir: Path) -> list[Path]:
    """Writes each dataset as CSV under output_dir and returns the written paths."""
    written = []
    for relative_path, frame in datasets.items():
        path = output_dir / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        frame.to_csv(path, index=False, lineterminator=cfg.CSV_LINE_TERMINATOR)
        written.append(path)
    return written


__all__ = ["generate_all", "write_datasets"]
