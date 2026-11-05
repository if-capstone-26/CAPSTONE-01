"""Daily deposit balances per office and leaf product.

Balances accumulate:  S(t) = S(t-1) * exp(r_t)  — geometric Brownian motion, so balances are lognormal —
extended with GARCH volatility, fat-tailed hierarchical shocks, jumps, calendar effects and rate-driven
shifts between CASA and deposito. No transactions happen on weekends / holidays. Interest accrues every
calendar day and is credited to the balance per period: tabungan & giro at month end, deposito on its
monthly placement date.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import config as cfg
from .bank_calendar import BankCalendar, activity_weights
from .hierarchy import OfficeGroups
from .products import CASA_PRODUCTS, DEPOSITO_PRODUCTS, DPK_PRODUCTS, product_index
from .rates import RateScenario, smooth_toward
from .scenarios import OfficeProfiles
from .seasonality import dpk_seasonality
from .shocks import JumpDraws, annual_to_daily_vol, draw_jumps, garch_returns, hierarchical_shocks

ANNUAL_VOL = {"tabungan": 0.06, "giro_retail": 0.12, "giro_corp": 0.40, "depo_retail": 0.07, "depo_corp": 0.30}
# Corporate balances revert towards their trend after large moves (half-life ~25-35 business days).
MEAN_REVERSION = {"tabungan": 0.0, "giro_retail": 0.0, "giro_corp": 0.025, "depo_retail": 0.0, "depo_corp": 0.02}
# Change in annual growth per +1 pp of the product's rate above its recent (EMA) level: a rate hike pulls
# funds into deposito and out of CASA for a few months, a cut does the opposite.
RATE_SENSITIVITY = {"tabungan": -0.30, "giro_retail": -0.20, "giro_corp": -0.40, "depo_retail": 0.60, "depo_corp": 0.80}
RATE_MEMORY_DAYS = 120  # half-life of the reference rate customers compare against
# Jump size distributions (mean, sd of the log jump): corporate funds move in large blocks, retail in small ones.
JUMP_DOWN_SHARE = 0.6
JUMP_SIZES = {
    "tabungan": ((-0.025, 0.010), (0.020, 0.010)),
    "giro_retail": ((-0.060, 0.030), (0.050, 0.025)),
    "giro_corp": ((-0.220, 0.120), (0.160, 0.100)),
    "depo_retail": ((-0.035, 0.015), (0.030, 0.015)),
    "depo_corp": ((-0.200, 0.100), (0.150, 0.080)),
}
INTEREST_TAX = 0.20  # final tax withheld before interest is credited
SEASONAL_DISPERSION = 0.5  # spread of calendar-effect strength across offices
# Transaction activity on weekends / holidays relative to a business day. Retail customers keep using ATM,
# BRImo, QRIS and BI-FAST; corporate transfers (RTGS/SKN) and deposito placements wait for the next business day.
CLOSED_DAY_ACTIVITY = {"tabungan": 0.40, "giro_retail": 0.20, "giro_corp": 0.0, "depo_retail": 0.0, "depo_corp": 0.0}


@dataclass(frozen=True)
class DpkResult:
    balance: np.ndarray  # (N, P, T) end-of-day balance, Rupiah
    interest_expense: np.ndarray  # (N, T) gross interest accrued per day (beban bunga)


def _per_product(values: dict[str, float]) -> np.ndarray:
    return np.array([values[p] for p in DPK_PRODUCTS])


def customer_rates(rates: RateScenario, premium: np.ndarray) -> np.ndarray:
    """(N, P, T) rate paid to customers, % p.a."""
    base = np.array([rates.deposit[p] for p in DPK_PRODUCTS])  # (P, T)
    return np.maximum(base[None, :, :] + premium[:, :, None], 0.0)


def _jump_draws(rng: np.random.Generator, intensity: np.ndarray, n_days: int) -> JumpDraws:
    """(N, P, T) jump draws with product-specific size distributions."""
    per_product = [
        draw_jumps(rng, intensity[:, p : p + 1], n_days, JUMP_DOWN_SHARE, *JUMP_SIZES[product])
        for p, product in enumerate(DPK_PRODUCTS)
    ]
    return JumpDraws(
        annual_intensity=intensity,
        uniform=np.concatenate([d.uniform for d in per_product], axis=1),
        size=np.concatenate([d.size for d in per_product], axis=1),
    )


def simulate_dpk(
    rng: np.random.Generator,
    groups: OfficeGroups,
    profiles: OfficeProfiles,
    calendar: BankCalendar,
    rates: RateScenario,
) -> DpkResult:
    n, n_products, n_days = profiles.dpk_initial.shape + (calendar.n_days,)
    activity = activity_weights(calendar.business, _per_product(CLOSED_DAY_ACTIVITY))  # (P, T)
    offered = profiles.dpk_initial > 0

    daily_vol = annual_to_daily_vol(_per_product(ANNUAL_VOL))[None, :] * profiles.dpk_vol_mult
    shocks = hierarchical_shocks(rng, groups, n_products, n_days)
    diffusion = garch_returns(shocks, daily_vol, activity, _jump_draws(rng, profiles.dpk_jump_intensity, n_days))
    # Calendar effects are shared, but their strength differs per office (customer base, local economy).
    dispersion = rng.lognormal(0.0, SEASONAL_DISPERSION, (n, n_products, 1))
    seasonal = dpk_seasonality(calendar, activity)[None, :, :] * dispersion
    kappa = _per_product(MEAN_REVERSION)[None, :]
    sensitivity = _per_product(RATE_SENSITIVITY)[None, :]

    rate = customer_rates(rates, profiles.deposit_premium)
    rate_gap = rate - smooth_toward(rate, RATE_MEMORY_DAYS)  # pp above the recent level
    drift = profiles.dpk_drift + sensitivity[:, :, None] * rate_gap  # annual

    casa = product_index(CASA_PRODUCTS)
    depo = product_index(DEPOSITO_PRODUCTS)
    day_of_month = calendar.dates.day.to_numpy()
    days_in_month = calendar.dates.days_in_month.to_numpy()

    log_balance = np.zeros((n, n_products))
    log_trend = np.zeros((n, n_products))
    accrued = np.zeros((n, n_products))
    balance = np.zeros((n, n_products, n_days))
    expense = np.zeros((n, n_days))

    for t in range(n_days):
        opening = profiles.open_day == t
        if opening.any():
            log_balance[opening] = np.log(np.where(offered[opening], profiles.dpk_initial[opening], 1.0))
            log_trend[opening] = log_balance[opening]
        alive = (profiles.open_day <= t)[:, None] & offered

        weight = activity[:, t][None, :]  # (1, P): share of a business day's activity
        if weight.any():
            mu = drift[:, :, t] / cfg.BUSINESS_DAYS_PER_YEAR * weight
            step = mu - 0.5 * daily_vol**2 * weight + diffusion[:, :, t] + seasonal[:, :, t]
            step += profiles.dpk_event_returns[:, :, t] - kappa * weight * (log_balance - log_trend)
            moving = alive & (weight > 0)
            log_balance = np.where(moving, log_balance + step, log_balance)
            log_trend = np.where(moving, log_trend + mu, log_trend)

        current = np.where(alive, np.exp(log_balance), 0.0)
        daily_interest = current * rate[:, :, t] / 100.0 / cfg.DAYS_PER_YEAR
        accrued += daily_interest
        expense[:, t] = daily_interest.sum(axis=1)

        credit = np.zeros((n, n_products), dtype=bool)
        if calendar.month_end[t]:
            credit[:, casa] = True
        credit_day = np.minimum(profiles.deposito_credit_day, days_in_month[t])
        credit[:, depo] |= (credit_day == day_of_month[t])[:, None]
        credit &= alive
        if credit.any():
            credited = np.where(credit, accrued * (1.0 - INTEREST_TAX), 0.0)
            growth = np.log1p(np.divide(credited, current, out=np.zeros_like(current), where=current > 0))
            log_balance += growth
            log_trend += growth
            accrued = np.where(credit, 0.0, accrued)
            current = np.where(alive, np.exp(log_balance), 0.0)

        balance[:, :, t] = current

    return DpkResult(balance=balance, interest_expense=expense)
