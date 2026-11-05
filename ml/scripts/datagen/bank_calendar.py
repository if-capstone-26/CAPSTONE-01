"""Indonesian banking calendar: business days, national holidays, month/quarter ends and Lebaran windows."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from . import config as cfg

# Libur nasional + cuti bersama (SKB 3 Menteri 2025 & 2026). Banks are closed on these days.
HOLIDAYS = {
    # 2025
    "2025-01-01": "Tahun Baru Masehi",
    "2025-01-27": "Isra Mikraj",
    "2025-01-28": "Cuti bersama Imlek",
    "2025-01-29": "Tahun Baru Imlek",
    "2025-03-28": "Cuti bersama Nyepi",
    "2025-03-29": "Nyepi",
    "2025-03-31": "Idulfitri",
    "2025-04-01": "Idulfitri",
    "2025-04-02": "Cuti bersama Idulfitri",
    "2025-04-03": "Cuti bersama Idulfitri",
    "2025-04-04": "Cuti bersama Idulfitri",
    "2025-04-07": "Cuti bersama Idulfitri",
    "2025-04-18": "Wafat Yesus Kristus",
    "2025-04-20": "Paskah",
    "2025-05-01": "Hari Buruh",
    "2025-05-12": "Waisak",
    "2025-05-13": "Cuti bersama Waisak",
    "2025-05-29": "Kenaikan Yesus Kristus",
    "2025-05-30": "Cuti bersama Kenaikan Yesus Kristus",
    "2025-06-01": "Hari Lahir Pancasila",
    "2025-06-06": "Iduladha",
    "2025-06-09": "Cuti bersama Iduladha",
    "2025-06-27": "Tahun Baru Islam",
    "2025-08-17": "Hari Kemerdekaan",
    "2025-08-18": "Cuti bersama Hari Kemerdekaan",
    "2025-09-05": "Maulid Nabi",
    "2025-12-25": "Natal",
    "2025-12-26": "Cuti bersama Natal",
    # 2026
    "2026-01-01": "Tahun Baru Masehi",
    "2026-01-16": "Isra Mikraj",
    "2026-02-16": "Cuti bersama Imlek",
    "2026-02-17": "Tahun Baru Imlek",
    "2026-03-18": "Cuti bersama Nyepi",
    "2026-03-19": "Nyepi",
    "2026-03-20": "Cuti bersama Idulfitri",
    "2026-03-21": "Idulfitri",
    "2026-03-22": "Idulfitri",
    "2026-03-23": "Cuti bersama Idulfitri",
    "2026-03-24": "Cuti bersama Idulfitri",
    "2026-04-03": "Wafat Yesus Kristus",
    "2026-04-05": "Paskah",
    "2026-05-01": "Hari Buruh",
    "2026-05-14": "Kenaikan Yesus Kristus",
    "2026-05-15": "Cuti bersama Kenaikan Yesus Kristus",
    "2026-05-27": "Iduladha",
    "2026-05-28": "Cuti bersama Iduladha",
    "2026-05-31": "Waisak",
    "2026-06-01": "Hari Lahir Pancasila",
    "2026-06-16": "Tahun Baru Islam",
    "2026-08-17": "Hari Kemerdekaan",
    "2026-08-25": "Maulid Nabi",
    "2026-12-24": "Cuti bersama Natal",
    "2026-12-25": "Natal",
}

LEBARAN_DATES = ["2025-03-31", "2026-03-21"]

PAYROLL_BUSINESS_DAYS = 3  # last business days of the month
EARLY_MONTH_BUSINESS_DAYS = 5  # first business days of the month
PERIOD_END_BUSINESS_DAYS = 2  # last business days of the month/quarter/year (window dressing)


@dataclass(frozen=True)
class BankCalendar:
    dates: pd.DatetimeIndex
    labels: list[str]
    business: np.ndarray  # bool (T,)
    month_end: np.ndarray  # last calendar day of the month
    year_start: np.ndarray  # 1 January
    day_of_year: np.ndarray  # 1-based
    payroll: np.ndarray  # last business days of the month
    early_month: np.ndarray  # first business days of the month
    month_close: np.ndarray  # last PERIOD_END business days of every month
    quarter_close: np.ndarray
    year_close: np.ndarray
    lebaran_offset: np.ndarray  # calendar days relative to the nearest Lebaran
    month_key: np.ndarray  # group keys for spread_over_windows
    quarter_key: np.ndarray
    year_key: np.ndarray
    lebaran_key: np.ndarray

    @property
    def n_days(self) -> int:
        return len(self.dates)


def _business_rank(business: np.ndarray, period: np.ndarray, from_end: bool) -> np.ndarray:
    """Rank (1-based) of each business day within its period, counted from the start or the end."""
    rank = np.zeros(len(business), dtype=int)
    for key in np.unique(period):
        idx = np.flatnonzero((period == key) & business)
        order = idx[::-1] if from_end else idx
        rank[order] = np.arange(1, len(order) + 1)
    return rank


def build_calendar(start: str = cfg.START_DATE, end: str = cfg.END_DATE) -> BankCalendar:
    dates = pd.date_range(start, end, freq="D")
    holidays = pd.DatetimeIndex(list(HOLIDAYS))
    business = (dates.weekday < 5) & ~dates.isin(holidays)

    month_key = (dates.year * 12 + dates.month).to_numpy()
    quarter_key = (dates.year * 4 + dates.quarter).to_numpy()
    year_key = dates.year.to_numpy()
    rank_month_end = _business_rank(business, month_key, from_end=True)
    rank_month_start = _business_rank(business, month_key, from_end=False)
    rank_quarter_end = _business_rank(business, quarter_key, from_end=True)
    rank_year_end = _business_rank(business, year_key, from_end=True)

    lebaran = pd.DatetimeIndex(LEBARAN_DATES)
    offsets = np.array([(dates - day).days for day in lebaran])  # (n_lebaran, T)
    nearest = np.abs(offsets).argmin(axis=0)
    lebaran_offset = offsets[nearest, np.arange(len(dates))]

    def window(rank: np.ndarray, size: int) -> np.ndarray:
        return (rank >= 1) & (rank <= size)

    return BankCalendar(
        dates=dates,
        labels=dates.strftime("%Y-%m-%d").tolist(),
        business=np.asarray(business),
        month_end=np.asarray(dates.is_month_end),
        year_start=np.asarray((dates.month == 1) & (dates.day == 1)),
        day_of_year=dates.dayofyear.to_numpy(),
        payroll=window(rank_month_end, PAYROLL_BUSINESS_DAYS),
        early_month=window(rank_month_start, EARLY_MONTH_BUSINESS_DAYS),
        month_close=window(rank_month_end, PERIOD_END_BUSINESS_DAYS),
        quarter_close=window(rank_quarter_end, PERIOD_END_BUSINESS_DAYS),
        year_close=window(rank_year_end, PERIOD_END_BUSINESS_DAYS),
        lebaran_offset=lebaran_offset,
        month_key=month_key,
        quarter_key=quarter_key,
        year_key=year_key,
        lebaran_key=nearest,
    )


def spread_over_windows(
    mask: np.ndarray, total: float, groups: np.ndarray, weights: np.ndarray | None = None
) -> np.ndarray:
    """Distributes `total` over the masked days of each group (e.g. each month or each Lebaran).

    Days share the total in proportion to `weights` (default: equally), e.g. less on low-activity holidays.
    """
    weights = np.ones(len(mask)) if weights is None else np.asarray(weights, dtype=float)
    mask = mask & (weights > 0)
    out = np.zeros(len(mask))
    for key in np.unique(groups[mask]):
        days = np.flatnonzero(mask & (groups == key))
        out[days] = total * weights[days] / weights[days].sum()
    return out


def activity_weights(business: np.ndarray, closed_day_activity: np.ndarray) -> np.ndarray:
    """(series, days) transaction activity: 1 on business days, the series' closed-day level otherwise."""
    return np.where(business[None, :], 1.0, np.asarray(closed_day_activity, dtype=float)[:, None])
