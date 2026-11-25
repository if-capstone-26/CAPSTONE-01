"""Converts between the published long CSV layout (one row per series x date) and wide in-memory frames."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg


def is_date_column(column: object) -> bool:
    """True for a YYYY-MM-DD column name of a wide frame."""
    return isinstance(column, str) and len(column) == 10 and column[:2] == "20" and column[4] == "-"


def id_columns(table: pd.DataFrame) -> list[str]:
    """Columns that identify a series: all but TANGGAL/NILAI in a long table, all but the dates in a wide one."""
    if cfg.DATE_COL in table.columns:
        return [c for c in table.columns if c not in (cfg.DATE_COL, cfg.VALUE_COL)]
    return [c for c in table.columns if not is_date_column(c)]


def to_long(wide: pd.DataFrame) -> pd.DataFrame:
    """Wide frame (id columns + one column per date) -> id columns + TANGGAL + NILAI, series-major, dates ascending."""
    ids = id_columns(wide)
    dates = [c for c in wide.columns if is_date_column(c)]
    meta = wide[ids].reset_index(drop=True)
    rows = meta.loc[meta.index.repeat(len(dates))].reset_index(drop=True)
    rows[cfg.DATE_COL] = np.tile(dates, len(meta))
    rows[cfg.VALUE_COL] = wide[dates].to_numpy().reshape(-1)
    return rows


def to_wide(long: pd.DataFrame) -> pd.DataFrame:
    """Long table -> wide frame (id columns + one column per date), series and dates in order of first appearance."""
    if cfg.DATE_COL not in long.columns:
        return long
    ids = id_columns(long)
    series = long[ids].drop_duplicates().reset_index(drop=True)
    dates = list(pd.unique(long[cfg.DATE_COL]))
    values = long.pivot(index=ids, columns=cfg.DATE_COL, values=cfg.VALUE_COL)
    order = pd.MultiIndex.from_frame(series) if len(ids) > 1 else pd.Index(series[ids[0]])
    values = values.reindex(index=order, columns=dates)
    values.columns.name = None
    return pd.concat([series, values.reset_index(drop=True)], axis=1)


def to_wide_all(tables: dict[str, pd.DataFrame]) -> dict[str, pd.DataFrame]:
    """Applies to_wide to every table; tables without a date column (the office profile) pass through."""
    return {path: to_wide(table) for path, table in tables.items()}


def key_only(table: pd.DataFrame) -> pd.DataFrame:
    """Drops the office metadata columns, keeping `Kode uker`; they are published once, in the office profile."""
    return table.drop(columns=[c for c in cfg.META_COLS if c != cfg.OFFICE_KEY and c in table.columns])


def with_office_meta(table: pd.DataFrame, profile: pd.DataFrame) -> pd.DataFrame:
    """Puts the office metadata columns from the profile back next to `Kode uker` (tables without it pass through)."""
    if cfg.OFFICE_KEY not in table.columns:
        return table
    meta_cols = [c for c in cfg.META_COLS if c != cfg.OFFICE_KEY]
    meta = profile.set_index(cfg.OFFICE_KEY)[meta_cols].reindex(table[cfg.OFFICE_KEY]).reset_index(drop=True)
    rest = table.drop(columns=cfg.OFFICE_KEY).reset_index(drop=True)
    return pd.concat([table[[cfg.OFFICE_KEY]].reset_index(drop=True), meta, rest], axis=1)
