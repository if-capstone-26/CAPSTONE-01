"""Synthetic RKAP (annual business plan) targets per area, published as one monthly lookup table.

RKAP is set top-down before the year starts, so it does not know the scenario an office will follow: each area
gets one planned growth rate per metric and year, drawn uniformly from RKAP_GROWTH. The target for month m of
year Y compounds the area's base balance (31 Dec of Y-1, or the first day of data for the first year) evenly up
to the year-end target: base x (1 + g) ^ (m / 12).

Office targets split each area target by the office's share of the area's base balance, so they add up exactly to
the area target. An office with no base balance (not open yet, or a Kantor Kas for loans) gets no target.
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


def area_targets(plan: RkapPlan, a: int, k: int, y: int, base: float) -> np.ndarray:
    """The twelve monthly targets of one area, metric and year, compounding the base evenly to year end."""
    months = np.arange(1, MONTHS_PER_YEAR + 1)
    return np.rint(base * (1 + plan.growth[a, k, y]) ** (months / MONTHS_PER_YEAR)).astype(np.int64)


def split_by_office(total: int, bases: np.ndarray) -> np.ndarray:
    """Splits a target over offices by their share of the base; whole Rupiah, leftover to the largest share."""
    shares = bases / bases.sum()
    parts = np.floor(total * shares).astype(np.int64)
    parts[np.argmax(bases)] += total - parts.sum()
    return parts


def month_labels(year: int) -> list[str]:
    """YYYY-MM for every month of a year."""
    return [f"{year}-{m:02d}" for m in range(1, MONTHS_PER_YEAR + 1)]


def rkap_frame(
    plan: RkapPlan, offices: pd.DataFrame, calendar: BankCalendar, balances: dict[str, np.ndarray]
) -> pd.DataFrame:
    """Monthly targets (NAMA AREA, INDIKATOR, BULAN, TARGET) from office x day balances keyed by RKAP metric."""
    office_area = offices[cfg.AREA_COL].to_numpy()
    rows = []
    for a, area in enumerate(plan.areas):
        in_area = office_area == area
        for k, metric in enumerate(cfg.RKAP_METRICS):
            area_total = balances[metric][in_area].sum(axis=0)
            for y, year in enumerate(plan.years):
                targets = area_targets(plan, a, k, y, float(area_total[base_day(calendar, year)]))
                rows.extend((area, metric, month, int(t)) for month, t in zip(month_labels(year), targets))
    return pd.DataFrame(rows, columns=[cfg.AREA_COL, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL, cfg.RKAP_TARGET_COL])


def rkap_uko_frame(
    plan: RkapPlan, offices: pd.DataFrame, calendar: BankCalendar, balances: dict[str, np.ndarray]
) -> pd.DataFrame:
    """Monthly targets per office (Kode uker, INDIKATOR, BULAN, TARGET); offices without a base balance are left out."""
    office_area = offices[cfg.AREA_COL].to_numpy()
    codes = offices[cfg.OFFICE_KEY].to_numpy()
    rows = []
    for office in range(len(codes)):
        a = plan.areas.index(office_area[office]) if office_area[office] in plan.areas else None
        if a is None:
            continue
        in_area = office_area == office_area[office]
        for k, metric in enumerate(cfg.RKAP_METRICS):
            for y, year in enumerate(plan.years):
                bases = balances[metric][:, base_day(calendar, year)].astype(float)
                if bases[office] <= 0:
                    continue
                planned = in_area & (bases > 0)
                position = int(np.flatnonzero(np.flatnonzero(planned) == office)[0])
                targets = area_targets(plan, a, k, y, float(bases[planned].sum()))
                shares = [split_by_office(int(t), bases[planned])[position] for t in targets]
                rows.extend((codes[office], metric, month, int(t)) for month, t in zip(month_labels(year), shares))
    return pd.DataFrame(rows, columns=[cfg.OFFICE_KEY, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL, cfg.RKAP_TARGET_COL])
