"""Income statement components and the financial ratios derived from them.

All P&L items are year-to-date cumulative (reset to 0 every 1 January), as in BRI reporting:
  COF  = beban bunga (annualised) / rata-rata DPK
  COC  = beban CKPN (annualised) / rata-rata total kredit
  CIR  = beban operasional non-bunga / NII,   NII = pendapatan bunga - beban bunga
  BOPO = beban operasional / pendapatan operasional
         beban operasional = beban bunga + beban non-bunga + beban CKPN
         pendapatan operasional = pendapatan bunga + fee based income
Pendapatan bunga includes net funds-transfer-pricing (FTP): offices with surplus funding (DPK > kredit)
earn FTP on the surplus, offices lending more than they collect pay it. This is what gives deposit-only
offices (Kantor Kas) a meaningful NII.
Aggregate ratios (KC konsol / area / region) must be computed from summed components, not averaged ratios.

Every expense is accrued daily (accrual basis), so the ratios are meaningful from the first days of January:
non-interest opex accrues every calendar day, one-off costs are amortised over a few months and the CKPN
charge follows a gradually booked allowance (see loan.py). A ratio that does not apply is NaN, never 0: COC
without loans, COF without deposits, CIR when NII <= 0, BOPO when operating income <= 0, and every ratio
before the office opens.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import config as cfg
from .bank_calendar import BankCalendar
from .dpk import DpkResult
from .loan import LoanResult
from .rates import RateScenario
from .scenarios import OfficeProfiles

FBI_RATE = {"dpk": 0.0020, "loan": 0.0030}  # annual fee income per Rupiah of balance
FBI_NOISE = 0.30
FIXED_COST_SHARE = 0.60  # salaries, rent, depreciation: accrued evenly every calendar day
OPEX_NOISE = 0.30  # day-to-day noise of the variable part (transactions, utilities, marketing)
LUMPY_OPEX = (2.0, 0.03)  # (events per year, size as share of annual budget): renovations, IT, campaigns
LUMPY_AMORTISATION_DAYS = 90  # one-off costs are amortised, not expensed in a single day
MIN_DENOMINATOR = 1.0  # Rupiah; a smaller (or negative) denominator makes the ratio NaN
BUDGET_WINDOW_DAYS = 60
NEW_OFFICE_COST_MULT = 1.5


@dataclass(frozen=True)
class FinanceResult:
    """Daily flows, Rupiah (N, T)."""

    beban_bunga: np.ndarray
    pendapatan_bunga: np.ndarray
    beban_ckpn: np.ndarray
    beban_nonbunga: np.ndarray
    fee_income: np.ndarray

    @property
    def beban_operasional(self) -> np.ndarray:
        return self.beban_bunga + self.beban_nonbunga + self.beban_ckpn

    @property
    def pendapatan_operasional(self) -> np.ndarray:
        return self.pendapatan_bunga + self.fee_income


def ytd_cumsum(flow: np.ndarray, calendar: BankCalendar) -> np.ndarray:
    """Year-to-date cumulative sum along time, restarting every 1 January."""
    out = np.zeros_like(flow)
    for year in np.unique(calendar.year_key):
        days = calendar.year_key == year
        out[:, days] = np.cumsum(flow[:, days], axis=1)
    return out


def ytd_open_days(open_day: np.ndarray, calendar: BankCalendar) -> np.ndarray:
    """(N, T) number of days the office has been open since 1 January (at least 1)."""
    alive = (np.arange(calendar.n_days)[None, :] >= open_day[:, None]).astype(float)
    return np.maximum(ytd_cumsum(alive, calendar), 1.0)


def safe_ratio(numerator: np.ndarray, denominator: np.ndarray) -> np.ndarray:
    """numerator / denominator; NaN where the denominator is not a meaningful positive amount."""
    numerator, denominator = np.broadcast_arrays(np.asarray(numerator, float), np.asarray(denominator, float))
    out = np.full(numerator.shape, np.nan)
    return np.divide(numerator, denominator, out=out, where=denominator > MIN_DENOMINATOR)


def amortise(amounts: np.ndarray, days: int) -> np.ndarray:
    """Spreads each amount of `amounts` (N, T) evenly over `days` calendar days starting on its own day."""
    running = np.cumsum(amounts / days, axis=1)
    flow = running.copy()
    flow[:, days:] -= running[:, :-days]
    return flow


def simulate_finance(
    rng: np.random.Generator,
    profiles: OfficeProfiles,
    calendar: BankCalendar,
    rates: RateScenario,
    dpk: DpkResult,
    loans: LoanResult,
) -> FinanceResult:
    n, n_days = dpk.interest_expense.shape
    business = calendar.business
    dpk_total = dpk.balance.sum(axis=1)
    loan_total = loans.outstanding.sum(axis=1)

    ftp_net = (dpk_total - loan_total) * rates.ftp[None, :] / 100.0 / cfg.DAYS_PER_YEAR
    pendapatan_bunga = loans.interest_income + ftp_net

    noise = rng.lognormal(-0.5 * FBI_NOISE**2, FBI_NOISE, (n, n_days))
    fee_income = (FBI_RATE["dpk"] * dpk_total + FBI_RATE["loan"] * loan_total) / cfg.BUSINESS_DAYS_PER_YEAR * noise
    fee_income *= business[None, :]

    # "Ratio first": the opex budget is set so CIR starts near each office's target; afterwards CIR moves
    # with rates, volumes and credit quality while costs grow on their own path.
    nii = pendapatan_bunga - dpk.interest_expense
    budget = np.zeros(n)
    for i in range(n):
        window = slice(profiles.open_day[i], profiles.open_day[i] + BUDGET_WINDOW_DAYS)
        annual_nii = max(nii[i, window].mean(), 0.0) * cfg.DAYS_PER_YEAR
        budget[i] = profiles.target_cir[i] * annual_nii * (NEW_OFFICE_COST_MULT if profiles.open_day[i] > 0 else 1.0)
    years = np.arange(n_days) / cfg.DAYS_PER_YEAR
    annual_cost = budget[:, None] * np.exp(profiles.opex_growth[:, None] * years[None, :])

    daily_cost = annual_cost / cfg.DAYS_PER_YEAR
    fixed = daily_cost * FIXED_COST_SHARE
    variable = daily_cost * (1 - FIXED_COST_SHARE) * rng.lognormal(-0.5 * OPEX_NOISE**2, OPEX_NOISE, (n, n_days))
    rate, size = LUMPY_OPEX
    lumps = (rng.random((n, n_days)) < rate / cfg.BUSINESS_DAYS_PER_YEAR) & business[None, :]
    lumpy = amortise(lumps * annual_cost * size * rng.lognormal(0.0, 0.5, (n, n_days)), LUMPY_AMORTISATION_DAYS)
    alive = np.arange(n_days)[None, :] >= profiles.open_day[:, None]

    return FinanceResult(
        beban_bunga=dpk.interest_expense,
        pendapatan_bunga=pendapatan_bunga * alive,
        beban_ckpn=loans.ckpn_expense * alive,
        beban_nonbunga=(fixed + variable + lumpy) * alive,
        fee_income=fee_income * alive,
    )


def ytd_components(finance: FinanceResult, calendar: BankCalendar) -> dict[str, np.ndarray]:
    """Year-to-date cumulative P&L components, keyed by output name."""
    return {
        "beban_bunga": ytd_cumsum(finance.beban_bunga, calendar),
        "pendapatan_bunga": ytd_cumsum(finance.pendapatan_bunga, calendar),
        "beban_ckpn": ytd_cumsum(finance.beban_ckpn, calendar),
        "beban_nonbunga": ytd_cumsum(finance.beban_nonbunga, calendar),
        "fee_based_income": ytd_cumsum(finance.fee_income, calendar),
        "beban_operasional": ytd_cumsum(finance.beban_operasional, calendar),
        "pendapatan_operasional": ytd_cumsum(finance.pendapatan_operasional, calendar),
    }


def financial_ratios(
    ytd: dict[str, np.ndarray],
    dpk_total: np.ndarray,
    loan_total: np.ndarray,
    open_day: np.ndarray,
    calendar: BankCalendar,
) -> dict[str, np.ndarray]:
    """COF, COC, CIR, BOPO as decimal fractions (N, T); NaN where the ratio does not apply.

    Averages and annualisation use open days only.
    """
    days_open = ytd_open_days(open_day, calendar)
    annualise = cfg.DAYS_PER_YEAR / days_open
    nii = ytd["pendapatan_bunga"] - ytd["beban_bunga"]
    ratios = {
        "COF (%)": safe_ratio(ytd["beban_bunga"] * annualise, ytd_cumsum(dpk_total, calendar) / days_open),
        "COC (%)": safe_ratio(ytd["beban_ckpn"] * annualise, ytd_cumsum(loan_total, calendar) / days_open),
        "CIR (%)": safe_ratio(ytd["beban_nonbunga"], nii),
        "BOPO (%)": safe_ratio(ytd["beban_operasional"], ytd["pendapatan_operasional"]),
    }
    is_open = np.arange(calendar.n_days)[None, :] >= open_day[:, None]
    return {name: np.where(is_open, values, np.nan) for name, values in ratios.items()}
