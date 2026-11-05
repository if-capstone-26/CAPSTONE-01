"""Shared helpers to turn simulated arrays into wide-format DataFrames (one column per date)."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg


def wide_frame(offices: pd.DataFrame, values: np.ndarray, dates: list[str]) -> pd.DataFrame:
    """META_COLS on the left, one column per date; `values` is (offices, days)."""
    meta = offices[cfg.META_COLS].reset_index(drop=True)
    return pd.concat([meta, pd.DataFrame(values, columns=dates)], axis=1)


def indicator_frame(
    offices: pd.DataFrame, indicators: dict[str, np.ndarray], dates: list[str], indicator_col: str
) -> pd.DataFrame:
    """One row per office x indicator (office-major), META_COLS + indicator column + dates."""
    meta = offices[cfg.META_COLS].reset_index(drop=True)
    names = list(indicators)
    rows = meta.loc[meta.index.repeat(len(names))].reset_index(drop=True)
    rows.insert(len(cfg.META_COLS), indicator_col, names * len(meta))
    stacked = np.stack([indicators[name] for name in names], axis=1).reshape(-1, len(dates))
    return pd.concat([rows, pd.DataFrame(stacked, columns=dates)], axis=1)


def series_frame(series: dict[str, np.ndarray], dates: list[str], label_col: str) -> pd.DataFrame:
    """Bank-wide series (no office metadata): one row per series."""
    frame = pd.DataFrame(np.vstack(list(series.values())), columns=dates)
    frame.insert(0, label_col, list(series))
    return frame


def to_rupiah(values: np.ndarray) -> np.ndarray:
    """Whole Rupiah as int64 (aggregates are summed after rounding so identities hold exactly)."""
    return np.rint(values).astype(np.int64)
