"""Synthetic RKAP (annual business plan) targets per area, published as one monthly lookup table.

RKAP is set top-down before the year starts, so it does not know the scenario an office will follow: each area
gets one planned growth rate per metric and year, drawn uniformly from RKAP_GROWTH. The target for month m of
year Y compounds the area's base balance (31 Dec of Y-1, or the first day of data for the first year) evenly up
to the year-end target: base x (1 + g) ^ (m / 12).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from . import config as cfg
from .bank_calendar import BankCalendar

RKAP_GROWTH = (0.08, 0.12)
MONTHS_PER_YEAR = 12


@dataclass(frozen=True)
class RkapPlan:
    areas: list[str]
    years: list[int]
    growth: np.ndarray  # areas x RKAP_METRICS x years


def plan_areas(offices: pd.DataFrame) -> list[str]:
    """Areas that get a plan, in profile order; the Regional Office label is not an area."""
    areas = pd.unique(offices[cfg.AREA_COL])
    return [area for area in areas if area != cfg.RO_AREA_LABEL]


def plan_years(calendar: BankCalendar) -> list[int]:
    """Calendar years covered by the data."""
    return sorted({int(label[:4]) for label in calendar.labels})


def draw_rkap(rng: np.random.Generator, offices: pd.DataFrame, calendar: BankCalendar) -> RkapPlan:
    """Draws the planned annual growth per area, metric and year."""
    areas = plan_areas(offices)
    years = plan_years(calendar)
    growth = rng.uniform(*RKAP_GROWTH, size=(len(areas), len(cfg.RKAP_METRICS), len(years)))
    return RkapPlan(areas, years, growth)


def base_day(calendar: BankCalendar, year: int) -> int:
    """Index of the balance the year's plan grows from: 31 Dec of the year before, else the first day of data."""
    previous_close = f"{year - 1}-12-31"
    labels = calendar.labels
    return labels.index(previous_close) if previous_close in labels else 0


def rkap_frame(
    plan: RkapPlan, offices: pd.DataFrame, calendar: BankCalendar, balances: dict[str, np.ndarray]
) -> pd.DataFrame:
    """Monthly targets (NAMA AREA, INDIKATOR, BULAN, TARGET) from office x day balances keyed by RKAP metric."""
    office_area = offices[cfg.AREA_COL].to_numpy()
    months = np.arange(1, MONTHS_PER_YEAR + 1)
    rows = []
    for a, area in enumerate(plan.areas):
        in_area = office_area == area
        for k, metric in enumerate(cfg.RKAP_METRICS):
            area_total = balances[metric][in_area].sum(axis=0)
            for y, year in enumerate(plan.years):
                base = float(area_total[base_day(calendar, year)])
                targets = np.rint(base * (1 + plan.growth[a, k, y]) ** (months / MONTHS_PER_YEAR)).astype(np.int64)
                rows.extend((area, metric, f"{year}-{m:02d}", int(t)) for m, t in zip(months, targets))
    return pd.DataFrame(rows, columns=[cfg.AREA_COL, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL, cfg.RKAP_TARGET_COL])
