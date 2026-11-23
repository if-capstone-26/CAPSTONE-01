"""Metric values per UKO at one date, computed from the raw daily CSVs over date-based windows.

Unlike the EWS series, non-positive values are kept: a balance that fell to zero or a denominator at or below
zero is the worst case, not missing data. Values are encoded as
- a finite number: the metric value;
- +inf / -inf: off the scale in that direction (e.g. CIR with net interest income <= 0 is +inf, Kredit that fell
  from a positive baseline to 0 has growth -inf), scored at SCORE_CAP when that direction is adverse;
- NaN: the metric does not apply (no lending at the office, office too new for the window), scored 0.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from ews.series import daily_flow, load_daily, load_profile

from .config import (
    BASELINE_DAYS,
    CKPN_BASELINE_DAYS,
    GROWTH_DAYS,
    LENDING_CODES,
    METRIC_CODES,
    NON_LENDING_TYPES,
    RECENT_DAYS,
    YEAR_LAG,
)

# Series name -> (file, is a year-to-date accrual turned into a daily flow).
SOURCES = {
    "dpk": ("dpk/dpk_dpk_iws_harian.csv", False),
    "kredit": ("loan/loan_os_total_harian.csv", False),
    "interest_expense": ("finance/finance_beban_bunga_harian.csv", True),
    "interest_income": ("finance/finance_pendapatan_bunga_harian.csv", True),
    "non_interest_expense": ("finance/finance_beban_nonbunga_harian.csv", True),
    "provisions": ("finance/finance_beban_ckpn_harian.csv", True),
    "operating_expense": ("finance/finance_beban_operasional_harian.csv", True),
    "operating_income": ("finance/finance_pendapatan_operasional_harian.csv", True),
}

DAY = pd.Timedelta(days=1)


def check_daily(name: str, frame: pd.DataFrame) -> None:
    """Fails unless the frame has exactly one row per calendar day, in order."""
    expected = pd.date_range(frame.index[0], frame.index[-1], freq="D")
    if not frame.index.equals(expected):
        raise ValueError(f"{name}: dates are not one row per calendar day")


def load_series(data_dir: Path) -> tuple[pd.DataFrame, dict[str, pd.DataFrame]]:
    """Office profile (UKO only) and the raw daily frames (calendar-day rows, office columns)."""
    profile = load_profile(data_dir)
    series = {}
    for name, (relative, is_ytd) in SOURCES.items():
        frame = load_daily(data_dir, relative, profile.index)
        check_daily(name, frame)
        series[name] = daily_flow(frame) if is_ytd else frame
    return profile, series


def window(series: dict[str, pd.DataFrame], name: str, end: pd.Timestamp, days: int) -> pd.DataFrame:
    """Rows of `name` dated in (end - days, end]; fails if the file does not cover every one of those dates."""
    frame = series[name]
    start = end - (days - 1) * DAY
    if start < frame.index[0] or end > frame.index[-1]:
        raise ValueError(
            f"{name}: window {start.date()}..{end.date()} is outside the data "
            f"({frame.index[0].date()}..{frame.index[-1].date()})"
        )
    return frame.loc[start:end]


def ratio(numerator: pd.Series, denominator: pd.Series) -> pd.Series:
    """numerator / denominator, +inf where the denominator is <= 0, NaN only where an input is missing."""
    result = numerator / denominator.where(denominator > 0)
    result[denominator <= 0] = np.inf
    return result.where(numerator.notna() & denominator.notna())


def log_change(now: pd.Series, before: pd.Series) -> pd.Series:
    """log(now / before) for a positive baseline; -inf when `now` fell to <= 0, NaN without a baseline."""
    result = np.log(now.where(now > 0) / before.where(before > 0))
    result[now <= 0] = -np.inf
    return result.where((before > 0) & now.notna())


def balance_growth(mean_now: pd.Series, last: pd.Series, before: pd.Series) -> pd.Series:
    """log_change of the mean balance, and -inf as soon as the balance on as_of is <= 0 from a positive
    baseline, even if it only fell to 0 inside the window (its window mean is still positive)."""
    result = log_change(mean_now, before)
    result[(last <= 0) & (before > 0)] = -np.inf
    return result


def cost_change(now: pd.Series, before: pd.Series) -> pd.Series:
    """log_change of a cost rate (CKPN). From a baseline <= 0 (no or reversed provisions) a positive rate now
    is +inf (adverse, scored SCORE_CAP); a rate that stays <= 0 has not risen and is 0."""
    result = log_change(now, before)
    from_nothing = (before <= 0) & now.notna()
    result[from_nothing & (now > 0)] = np.inf
    result[from_nothing & (now <= 0)] = 0.0
    return result


def growth_windows(as_of: pd.Timestamp) -> tuple[pd.Timestamp, pd.Timestamp]:
    """End of the current growth window and of the baseline window centred on the same days a year earlier."""
    baseline_end = as_of - YEAR_LAG * DAY + ((BASELINE_DAYS - GROWTH_DAYS) // 2) * DAY
    return as_of, baseline_end


def first_dates(as_of: pd.Timestamp) -> dict[str, pd.Timestamp]:
    """Earliest date each metric reads; an office opened after it has no value for that metric."""
    _, baseline_end = growth_windows(as_of)
    ratio_start = as_of - (RECENT_DAYS - 1) * DAY
    growth_start = baseline_end - (BASELINE_DAYS - 1) * DAY
    ckpn_start = ratio_start - CKPN_BASELINE_DAYS * DAY
    return {
        "cir": ratio_start,
        "coc": ratio_start,
        "cof": ratio_start,
        "bopo": ratio_start,
        "ckpn": ckpn_start,
        "dpk": growth_start,
        "kredit": growth_start,
    }


def lending_offices(profile: pd.DataFrame, series: dict[str, pd.DataFrame], as_of: pd.Timestamp) -> pd.Series:
    """True for offices that extend credit: not a non-lending type, and loans > 0 at some point since the
    start of the yearly baseline. An office whose loans fell to 0 still lends, and is scored as such."""
    since = first_dates(as_of)["kredit"]
    had_loans = (series["kredit"].loc[since:as_of].max() > 0).reindex(profile.index, fill_value=False)
    return ~profile["TIPE KANTOR"].isin(NON_LENDING_TYPES) & had_loans


def build_features(
    profile: pd.DataFrame, series: dict[str, pd.DataFrame], as_of: pd.Timestamp | None = None
) -> pd.DataFrame:
    """One row per UKO, one column per metric code (see the module docstring for the value encoding).

    Ratios (CIR, CoC, CoF, BOPO): computed once from components summed over the last RECENT_DAYS.
    CKPN: log change of the daily provision rate of the last RECENT_DAYS against the CKPN_BASELINE_DAYS before
    (+inf when it turns positive from a baseline <= 0).
    DPK and Kredit: log growth of the mean balance of the last GROWTH_DAYS against the mean of BASELINE_DAYS
    centred on the same days YEAR_LAG earlier (-inf when the balance on as_of is <= 0).
    """
    as_of = latest_date(series) if as_of is None else pd.Timestamp(as_of)

    def total(name: str, end: pd.Timestamp = as_of, days: int = RECENT_DAYS) -> pd.Series:
        return window(series, name, end, days).sum(min_count=1)

    def mean(name: str, end: pd.Timestamp, days: int) -> pd.Series:
        return window(series, name, end, days).mean()

    per_year = 365 / RECENT_DAYS
    net_interest = total("interest_income") - total("interest_expense")
    features = pd.DataFrame(index=profile.index)
    features["cir"] = ratio(total("non_interest_expense"), net_interest)
    features["coc"] = ratio(total("provisions") * per_year, mean("kredit", as_of, RECENT_DAYS))
    features["cof"] = ratio(total("interest_expense") * per_year, mean("dpk", as_of, RECENT_DAYS))
    features["bopo"] = ratio(total("operating_expense"), total("operating_income"))

    ckpn_baseline_end = as_of - RECENT_DAYS * DAY
    features["ckpn"] = cost_change(
        total("provisions") / RECENT_DAYS,
        total("provisions", ckpn_baseline_end, CKPN_BASELINE_DAYS) / CKPN_BASELINE_DAYS,
    )
    now_end, before_end = growth_windows(as_of)
    for code in ("dpk", "kredit"):
        features[code] = balance_growth(
            mean(code, now_end, GROWTH_DAYS),
            window(series, code, as_of, 1).iloc[-1],
            mean(code, before_end, BASELINE_DAYS),
        )

    opened = pd.to_datetime(profile["TANGGAL_BUKA"])
    for code, first in first_dates(as_of).items():
        features.loc[opened > first, code] = np.nan
    features.loc[~lending_offices(profile, series, as_of), list(LENDING_CODES)] = np.nan
    return features[list(METRIC_CODES)]


def latest_date(series: dict[str, pd.DataFrame]) -> pd.Timestamp:
    """Last date present in every source."""
    return min(frame.index[-1] for frame in series.values())


def as_of_date(series: dict[str, pd.DataFrame], as_of: str | None) -> pd.Timestamp:
    """`as_of` (latest common date when omitted); fails beyond the data."""
    latest = latest_date(series)
    if as_of is None:
        return latest
    date = pd.Timestamp(as_of)
    if date > latest:
        raise ValueError(f"--as-of {date.date()} is after the last data date {latest.date()}")
    return date
