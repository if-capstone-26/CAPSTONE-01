"""Shared helpers to turn per-office series into wide-format DataFrames."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg


def wide_frame(offices: pd.DataFrame, rows: list[np.ndarray], dates: list[str]) -> pd.DataFrame:
    """META_COLS on the left, one column per date; `rows` is aligned with `offices`."""
    meta = offices[cfg.META_COLS].reset_index(drop=True)
    values = pd.DataFrame(np.vstack(rows), columns=dates)
    return pd.concat([meta, values], axis=1)


def collect(keys: list[str]) -> dict[str, list[np.ndarray]]:
    """Empty per-key row buffers, preserving key order."""
    return {key: [] for key in keys}
