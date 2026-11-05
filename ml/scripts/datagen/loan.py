"""Daily loan book per office and segment: outstanding (OS), Kol-2 and NPL, interest income and CKPN.

OS accumulates like the deposits (GBM + GARCH + hierarchical fat-tailed shocks, business days only).
Kol-2 / NPL ratios follow a mean-reverting logit process around each office's scenario path, so quality
drifts, overshoots and recovers instead of moving in straight lines. Kol-2 and NPL are parts of OS.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import config as cfg
from .bank_calendar import BankCalendar
from .hierarchy import OfficeGroups
from .products import LOAN_SEGMENTS
from .rates import RateScenario
from .scenarios import OfficeProfiles
from .seasonality import kol2_intramonth, loan_seasonality
from .shocks import annual_to_daily_vol, garch_returns, hierarchical_shocks

ANNUAL_VOL = {"mikro": 0.05, "small": 0.07, "konsumer": 0.04, "medium": 0.10}
RATE_SENSITIVITY = -0.02  # annual growth change per +1 pp of the segment yield vs its start

QUALITY_REVERSION = 0.01  # per business day, logit deviation from the scenario path (half-life ~3 months)
QUALITY_VOL = 0.02  # daily logit shock scale
MAX_KOL2, MAX_NPL = 0.25, 0.20

# CKPN (impairment allowance) model: stage coverage of the outstanding stock plus provisions for new defaults.
COVERAGE = {"current": 0.008, "kol2": 0.12, "npl": 0.55}
DEFAULT_FLOW = {"npl": 1.2, "kol2": 0.25}  # annual new-default rate per unit of NPL / Kol-2 ratio
LOSS_GIVEN_DEFAULT = 0.65
# The required allowance is re-estimated from the staging (Kol-2 / NPL) at every month end, as in a monthly
# CKPN run, and each month's change is built up gradually: accrued evenly over the days of the next
# ALLOWANCE_BUILD_MONTHS months. Daily noise in the quality ratios therefore never turns into large one-day
# charges or releases, and a single bad month does not dominate the early-year (YTD) ratios.
ALLOWANCE_BUILD_MONTHS = 1


@dataclass(frozen=True)
class LoanResult:
    outstanding: np.ndarray  # (N, S, T)
    kol2: np.ndarray  # (N, S, T)
    npl: np.ndarray  # (N, S, T)
    interest_income: np.ndarray  # (N, T) accrued on performing loans
    ckpn_expense: np.ndarray  # (N, T) impairment charge accrued daily (negative on net releases)


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def _expit(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


def carry_forward(values: np.ndarray, active: np.ndarray) -> np.ndarray:
    """Holds the last active-day value over inactive days (last axis is time)."""
    idx = np.where(active, np.arange(len(active)), 0)
    np.maximum.accumulate(idx, out=idx)
    return values[..., idx]


def quality_ratios(
    rng: np.random.Generator, groups: OfficeGroups, target: np.ndarray, business: np.ndarray, cap: float
) -> np.ndarray:
    """(N, S, T) ratio path: the scenario `target` plus a slow, mean-reverting logit deviation driven by
    hierarchical fat-tailed shocks. Quality only changes on business days."""
    n, n_segments, n_days = target.shape
    shocks = hierarchical_shocks(rng, groups, n_segments, n_days) * QUALITY_VOL
    goal = carry_forward(_logit(target), business)
    deviation = np.zeros((n, n_segments))
    out = np.empty_like(target)
    for t in range(n_days):
        if business[t]:
            deviation = (1.0 - QUALITY_REVERSION) * deviation + shocks[:, :, t]
        out[:, :, t] = _expit(goal[:, :, t] + deviation)
    return np.minimum(out, cap)


def monthly_allowance_charge(required: np.ndarray, open_day: np.ndarray, calendar: BankCalendar) -> np.ndarray:
    """(N, T) daily allowance charge: each month-end change of the required allowance, accrued evenly over the
    following ALLOWANCE_BUILD_MONTHS months."""
    n, n_days = required.shape
    days = np.arange(n_days)
    start = required[np.arange(n), open_day][:, None]
    required = np.where(days[None, :] < open_day[:, None], start, required)  # no change before opening
    month_ends = np.flatnonzero(calendar.month_end)
    change = np.diff(required[:, month_ends], axis=1)  # (N, months-1): change over each completed month
    charge = np.zeros((n, n_days))
    for m, end in enumerate(month_ends[1:]):
        for ahead in range(1, ALLOWANCE_BUILD_MONTHS + 1):
            month = calendar.month_key == calendar.month_key[end] + ahead
            if month.any():
                charge[:, month] += change[:, m : m + 1] / ALLOWANCE_BUILD_MONTHS / month.sum()
    return np.where(days[None, :] >= open_day[:, None], charge, 0.0)


def simulate_loans(
    rng: np.random.Generator,
    groups: OfficeGroups,
    profiles: OfficeProfiles,
    calendar: BankCalendar,
    rates: RateScenario,
) -> LoanResult:
    n, n_segments = profiles.loan_initial.shape
    n_days = calendar.n_days
    business = calendar.business
    offered = profiles.loan_initial > 0

    daily_vol = annual_to_daily_vol(np.array([ANNUAL_VOL[s] for s in LOAN_SEGMENTS]))[None, :] * profiles.loan_vol_mult
    diffusion = garch_returns(hierarchical_shocks(rng, groups, n_segments, n_days), daily_vol, business)
    seasonal = loan_seasonality(calendar)[None, :, :]
    yields = np.array([rates.loan[s] for s in LOAN_SEGMENTS])  # (S, T)
    drift = profiles.loan_drift + RATE_SENSITIVITY * (yields - yields[:, :1])[None, :, :]

    log_os = np.zeros((n, n_segments))
    outstanding = np.zeros((n, n_segments, n_days))
    for t in range(n_days):
        opening = profiles.open_day == t
        if opening.any():
            log_os[opening] = np.log(np.where(offered[opening], profiles.loan_initial[opening], 1.0))
        alive = (profiles.open_day <= t)[:, None] & offered
        if business[t]:
            mu = drift[:, :, t] / cfg.BUSINESS_DAYS_PER_YEAR
            step = mu - 0.5 * daily_vol**2 + diffusion[:, :, t] + seasonal[:, :, t]
            log_os = np.where(alive, log_os + step, log_os)
        outstanding[:, :, t] = np.where(alive, np.exp(log_os), 0.0)

    intramonth = carry_forward(kol2_intramonth(calendar), business)
    kol2_ratio = np.minimum(quality_ratios(rng, groups, profiles.kol2_target, business, MAX_KOL2) * intramonth, MAX_KOL2)
    npl_ratio = quality_ratios(rng, groups, profiles.npl_target, business, MAX_NPL)
    kol2 = outstanding * kol2_ratio
    npl = outstanding * npl_ratio

    performing = outstanding - npl
    interest_income = (performing * yields[None, :, :] / 100.0 / cfg.DAYS_PER_YEAR).sum(axis=1)

    allowance = (
        COVERAGE["current"] * (outstanding - kol2 - npl) + COVERAGE["kol2"] * kol2 + COVERAGE["npl"] * npl
    ).sum(axis=1)
    allowance_change = monthly_allowance_charge(allowance, profiles.open_day, calendar)
    new_defaults = (
        (DEFAULT_FLOW["npl"] * npl + DEFAULT_FLOW["kol2"] * kol2).sum(axis=1) * LOSS_GIVEN_DEFAULT / cfg.DAYS_PER_YEAR
    )
    return LoanResult(
        outstanding=outstanding,
        kol2=kol2,
        npl=npl,
        interest_income=interest_income,
        ckpn_expense=allowance_change + new_defaults,
    )
