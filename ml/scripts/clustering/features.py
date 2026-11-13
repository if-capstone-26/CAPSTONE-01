"""Metric values per UKO at one date, built on the EWS daily series."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from ews.series import build_series, business_days_only, daily_flow, load_profile, load_wide, trailing_sum

from .config import CKPN_DAYS, GROWTH_DAYS, METRIC_CODES, RATIO_DAYS, YEAR_LAG

RATIO_CODES = ("cir", "coc", "cof", "bopo")
HISTORY_NEEDED = YEAR_LAG + CKPN_DAYS


def bopo_series(data_dir: Path, offices: pd.Index) -> pd.DataFrame:
    """Trailing-30-day BOPO (operating expenses / operating income) on business days."""
    expenses = trailing_sum(daily_flow(load_wide(data_dir, "finance/finance_beban_operasional_harian.csv", offices)))
    income = trailing_sum(daily_flow(load_wide(data_dir, "finance/finance_pendapatan_operasional_harian.csv", offices)))
    bopo = (expenses / income.where(income > 0)).replace([np.inf, -np.inf], np.nan)
    return business_days_only(bopo)


def load_series(data_dir: Path) -> tuple[pd.DataFrame, dict[str, pd.DataFrame]]:
    """Office profile (UKO only) and the daily series every feature is computed from."""
    profile = load_profile(data_dir)
    series = build_series(data_dir, profile.index)
    series["bopo"] = bopo_series(data_dir, profile.index)
    return profile, series


def window_mean(frame: pd.DataFrame, end: int, days: int) -> pd.Series:
    """Mean of the `days` rows ending at row position `end` (inclusive)."""
    return frame.iloc[end - days + 1 : end + 1].mean()


def yearly_log_change(frame: pd.DataFrame, end: int, days: int) -> pd.Series:
    """log(mean of the last `days` / mean of the same window one year earlier)."""
    now = window_mean(frame, end, days)
    before = window_mean(frame, end - YEAR_LAG, days)
    return np.log(now / before.where(before > 0))


def build_features(
    profile: pd.DataFrame, series: dict[str, pd.DataFrame], as_of: pd.Timestamp | None = None
) -> pd.DataFrame:
    """One row per UKO, one column per metric code; NaN where a metric does not apply or lacks history.

    Ratios: mean over the last RATIO_DAYS. DPK and Kredit: year-over-year log growth. CKPN: year-over-year
    log change of provisions over CKPN_DAYS. Offices opened less than a year before have no yearly features.
    """
    dates = series["dpk"].index
    as_of = dates[-1] if as_of is None else pd.Timestamp(as_of)
    end = int(dates.searchsorted(as_of, side="right")) - 1
    if end < HISTORY_NEEDED:
        raise ValueError(f"as_of {as_of.date()} needs {HISTORY_NEEDED} business days of history")

    features = pd.DataFrame(index=profile.index)
    for code in RATIO_CODES:
        features[code] = window_mean(series[code], end, RATIO_DAYS)
    features["ckpn"] = yearly_log_change(series["ckpn"], end, CKPN_DAYS)
    features["dpk"] = yearly_log_change(series["dpk"], end, GROWTH_DAYS)
    features["kredit"] = yearly_log_change(series["kredit"], end, GROWTH_DAYS)

    opened = pd.to_datetime(profile["TANGGAL_BUKA"])
    too_new = opened > dates[end - YEAR_LAG - CKPN_DAYS + 1]
    features.loc[too_new, ["ckpn", "dpk", "kredit"]] = np.nan
    return features[list(METRIC_CODES)].replace([np.inf, -np.inf], np.nan)


def as_of_date(series: dict[str, pd.DataFrame], as_of: str | None) -> pd.Timestamp:
    """Last business day on or before `as_of` (latest data date when omitted)."""
    dates = series["dpk"].index
    if as_of is None:
        return dates[-1]
    return dates[dates <= pd.Timestamp(as_of)][-1]
