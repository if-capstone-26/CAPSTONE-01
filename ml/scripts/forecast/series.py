"""Builds the calendar-day series the dashboard charts, one frame of date rows by office columns per series."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from .config import SERIES

OFFICE_COL = "Kode uker"
DATE_COL = "TANGGAL"
VALUE_COL = "NILAI"
REGIONAL_OFFICE = "REGIONAL OFFICE"


def load_offices(data_dir: Path) -> pd.Index:
    """Lists the UKO codes from the office profile; Regional Offices are not UKO."""
    profile = pd.read_csv(data_dir / "meta" / "uko_profile.csv", dtype={OFFICE_COL: str})
    return pd.Index(profile.loc[profile["TIPE KANTOR"] != REGIONAL_OFFICE, OFFICE_COL])


def load_daily(data_dir: Path, relative: str, offices: pd.Index) -> pd.DataFrame:
    """Reads a long daily CSV as a frame of date rows by office columns."""
    table = pd.read_csv(data_dir / relative, usecols=[OFFICE_COL, DATE_COL, VALUE_COL], dtype={OFFICE_COL: str})
    frame = table.pivot(index=DATE_COL, columns=OFFICE_COL, values=VALUE_COL).astype(float)
    frame.index = pd.to_datetime(frame.index)
    frame = frame.sort_index()
    frame.index.name = None
    frame.columns.name = None
    return frame.reindex(columns=offices)


def share(part: pd.DataFrame, whole: pd.DataFrame) -> pd.DataFrame:
    """Part as a percentage of the whole, NaN where the whole is not positive (as the backend shows it)."""
    return part / whole.where(whole > 0) * 100


def forecastable(frame: pd.DataFrame) -> pd.DataFrame:
    """Keeps offices with a finite latest value and some non-zero history."""
    values = frame.replace([np.inf, -np.inf], np.nan)
    keep = values.iloc[-1].notna() & values.fillna(0).ne(0).any()
    return values.loc[:, keep]


def build_series(data_dir: Path, offices: pd.Index) -> dict[str, pd.DataFrame]:
    """Returns one forecastable frame per series id, all on the same calendar-day index."""
    cache: dict[str, pd.DataFrame] = {}

    def load(relative: str) -> pd.DataFrame:
        if relative not in cache:
            cache[relative] = load_daily(data_dir, relative, offices)
        return cache[relative]

    frames = {}
    for series in SERIES:
        frame = load(series.file)
        if series.share_of:
            frame = share(frame, load(series.share_of))
        frames[series.id] = forecastable(frame)
    index = frames[SERIES[0].id].index
    return {key: frame.reindex(index) for key, frame in frames.items()}


def contexts(frame: pd.DataFrame, end: int, length: int) -> np.ndarray:
    """History up to and including row `end`, as (offices, length) with NaN before the data starts."""
    values = frame.to_numpy(dtype=np.float64).T[:, max(0, end + 1 - length) : end + 1]
    if values.shape[1] < length:
        pad = np.full((values.shape[0], length - values.shape[1]), np.nan)
        values = np.concatenate([pad, values], axis=1)
    return values
