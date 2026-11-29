"""Metric values per UKO on any date, and their month-on-month and year-to-date changes. All numbers are
computed here; the LLM only interprets them."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from clustering.features import check_daily, load_series, ratio, window
from ews.series import load_daily

from .config import FLOW_DAYS, METRICS

EXTRA_SOURCES = {
    "npl": "loan/loan_npl_total_harian.csv",
    "kol2": "loan/loan_kol2_total_harian.csv",
}


def load_llm_series(data_dir: Path) -> tuple[pd.DataFrame, dict[str, pd.DataFrame]]:
    """The clustering's raw daily frames plus the NPL and Kol-2 balances."""
    profile, series = load_series(data_dir)
    for name, relative in EXTRA_SOURCES.items():
        frame = load_daily(data_dir, relative, profile.index)
        check_daily(name, frame)
        series[name] = frame
    return profile, series


def values_on(series: dict[str, pd.DataFrame], date: pd.Timestamp) -> pd.DataFrame:
    """One row per office, one column per LLM metric key, on `date`. Ratios and CKPN cover the trailing FLOW_DAYS;
    +inf marks a ratio whose denominator is <= 0. Raises ValueError when `date` is outside the data."""

    def total(name: str) -> pd.Series:
        return window(series, name, date, FLOW_DAYS).sum(min_count=1)

    def balance(name: str) -> pd.Series:
        return window(series, name, date, 1).iloc[-1]

    def average(name: str) -> pd.Series:
        return window(series, name, date, FLOW_DAYS).mean()

    per_year = 365 / FLOW_DAYS
    loans = balance("kredit")
    values = {
        "dpk": balance("dpk"),
        "kredit": loans,
        "npl_ratio": ratio(balance("npl"), loans),
        "kol2_ratio": ratio(balance("kol2"), loans),
        "ckpn": total("provisions"),
        "cof": ratio(total("interest_expense") * per_year, average("dpk")),
        "coc": ratio(total("provisions") * per_year, average("kredit")),
        "cir": ratio(total("non_interest_expense"), total("interest_income") - total("interest_expense")),
        "bopo": ratio(total("operating_expense"), total("operating_income")),
    }
    return pd.DataFrame(values)[[m.key for m in METRICS]]


def values_or_none(series: dict[str, pd.DataFrame], date: pd.Timestamp) -> pd.DataFrame | None:
    try:
        return values_on(series, date)
    except ValueError:
        return None


def change(now: pd.DataFrame, before: pd.DataFrame | None) -> pd.DataFrame:
    """Ratios: difference (percentage points). Amounts: relative change. NaN where either side is not finite
    or an amount's base is <= 0."""
    if before is None:
        return pd.DataFrame(np.nan, index=now.index, columns=now.columns)
    result = pd.DataFrame(index=now.index)
    for metric in METRICS:
        a, b = now[metric.key], before[metric.key]
        if metric.unit == "ratio":
            diff = a - b
        else:
            diff = a / b.where(b > 0) - 1
        result[metric.key] = diff.where(np.isfinite(a) & np.isfinite(b))
    return result


def reference_dates(as_of: pd.Timestamp) -> dict[str, pd.Timestamp]:
    """Month-on-month: same day one month earlier. Year-to-date: 31 December of the previous year."""
    return {
        "mom": as_of - pd.DateOffset(months=1),
        "ytd": pd.Timestamp(year=as_of.year - 1, month=12, day=31),
    }


def metric_table(series: dict[str, pd.DataFrame], as_of: pd.Timestamp) -> dict[str, pd.DataFrame]:
    """Values on as_of, and their MoM and YTD changes."""
    now = values_on(series, as_of)
    dates = reference_dates(as_of)
    return {
        "value": now,
        "mom_change": change(now, values_or_none(series, dates["mom"])),
        "ytd_change": change(now, values_or_none(series, dates["ytd"])),
    }
