"""Calendar effects as additive daily log-returns (each event nets to ~zero over its cycle).

Payroll at month end, spending early in the month, THR and withdrawals before Lebaran, corporate window
dressing at month / quarter / year end, and loan disbursement pushes before period closes.
"""

from __future__ import annotations

import numpy as np

from .bank_calendar import BankCalendar, spread_over_windows
from .products import DPK_PRODUCTS, LOAN_SEGMENTS


def _lebaran_window(calendar: BankCalendar, first: int, last: int) -> np.ndarray:
    """Calendar days around Lebaran (open or closed); spreading weights decide how much moves each day."""
    offset = calendar.lebaran_offset
    return (offset >= first) & (offset <= last)


def _new_quarter_start(calendar: BankCalendar) -> np.ndarray:
    return calendar.early_month & np.isin(calendar.dates.month, [1, 4, 7, 10])


def _new_year_start(calendar: BankCalendar) -> np.ndarray:
    return calendar.early_month & (calendar.dates.month == 1)


def _year_end_spending(calendar: BankCalendar) -> np.ndarray:
    return np.asarray((calendar.dates.month == 12) & (calendar.dates.day >= 18))


def _new_year_inflow(calendar: BankCalendar) -> np.ndarray:
    return calendar.business & (calendar.dates.month == 1) & (calendar.dates.day <= 15)


def dpk_seasonality(calendar: BankCalendar, activity: np.ndarray) -> np.ndarray:
    """(products, days) additive log-returns for each leaf deposit product.

    `activity` (products, days) weights how much of a window's effect lands on each day, so retail
    Lebaran withdrawals keep running (ATM / mobile banking) through the cuti bersama.
    """
    c = calendar
    month, quarter, year, lebaran = c.month_key, c.quarter_key, c.year_key, c.lebaran_key
    thr = _lebaran_window(c, -21, -15) & c.business  # THR is paid on business days
    withdraw = _lebaran_window(c, -10, 3)  # mudik & holiday spending, also during the holidays
    comeback = _lebaran_window(c, 7, 35)
    weights = dict(zip(DPK_PRODUCTS, activity))

    def s(mask, total, groups, product=None):
        return spread_over_windows(mask, total, groups, weights[product] if product else None)

    effects = {
        "tabungan": s(c.payroll, 0.012, month) + s(c.early_month, -0.012, month)
        + s(thr, 0.025, lebaran) + s(withdraw, -0.060, lebaran, "tabungan")
        + s(comeback, 0.035, lebaran, "tabungan")
        + s(_year_end_spending(c), -0.010, year, "tabungan") + s(_new_year_inflow(c), 0.010, year),
        "giro_retail": s(c.payroll, -0.015, month) + s(c.early_month, 0.015, month)
        + s(thr, -0.040, lebaran) + s(comeback, 0.040, lebaran, "giro_retail"),
        "giro_corp": s(c.month_close, 0.030, month) + s(c.early_month, -0.030, month)
        + s(c.quarter_close, 0.040, quarter) + s(_new_quarter_start(c), -0.040, quarter)
        + s(c.year_close, 0.060, year) + s(_new_year_start(c), -0.060, year),
        "depo_retail": s(withdraw, -0.020, lebaran, "depo_retail") + s(comeback, 0.020, lebaran, "depo_retail"),
        "depo_corp": s(c.quarter_close, 0.030, quarter) + s(_new_quarter_start(c), -0.030, quarter),
    }
    return np.array([effects[p] for p in DPK_PRODUCTS])


def loan_seasonality(calendar: BankCalendar) -> np.ndarray:
    """(segments, days): disbursement push before month / year close, repayments early in the month."""
    c = calendar
    pattern = (
        spread_over_windows(c.month_close, 0.004, c.month_key)
        + spread_over_windows(c.early_month, -0.004, c.month_key)
        + spread_over_windows(c.year_close, 0.008, c.year_key)
        + spread_over_windows(_new_year_start(c), -0.008, c.year_key)
    )
    return np.repeat(pattern[None, :], len(LOAN_SEGMENTS), axis=0)


def kol2_intramonth(calendar: BankCalendar) -> np.ndarray:
    """(days,) multiplier: arrears build up mid-month and are cleared by the month-end collection push."""
    day = calendar.dates.day.to_numpy()
    multiplier = np.where((day >= 6) & (day <= 25), 1.06, 1.0)
    return np.where(calendar.month_close, 0.95, multiplier)
