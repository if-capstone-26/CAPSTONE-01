"""Stochastic building blocks: hierarchical fat-tailed shocks, GARCH(1,1) volatility and jumps.

Daily log-returns are built as   eps = sigma_t * z_t   (+ jumps), where
  z_t      ~ standardized Student-t, mixed from nested factors (national > region > area > KC > office > series),
  sigma_t  follows GARCH(1,1), giving volatility clustering.
Shared factors make daily changes more correlated the closer two series are in the hierarchy.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import config as cfg
from .hierarchy import OfficeGroups


@dataclass(frozen=True)
class FactorLoadings:
    """Variance share of each factor level; must sum to 1."""

    national: float = 0.05
    region: float = 0.08
    area: float = 0.10
    kc: float = 0.12
    office: float = 0.40
    idio: float = 0.25

    def __post_init__(self):
        total = self.national + self.region + self.area + self.kc + self.office + self.idio
        if not np.isclose(total, 1.0):
            raise ValueError(f"factor loadings must sum to 1, got {total}")


@dataclass(frozen=True)
class GarchParams:
    alpha: float = 0.12
    beta: float = 0.86


T_DEGREES_OF_FREEDOM = 5


def standardized_t(rng: np.random.Generator, size, df: int = T_DEGREES_OF_FREEDOM) -> np.ndarray:
    """Student-t draws scaled to unit variance (fat tails)."""
    return rng.standard_t(df, size=size) / np.sqrt(df / (df - 2))


def hierarchical_shocks(
    rng: np.random.Generator,
    groups: OfficeGroups,
    n_series: int,
    n_days: int,
    loadings: FactorLoadings = FactorLoadings(),
) -> np.ndarray:
    """Unit-variance shocks of shape (offices, series, days) with nested correlation."""
    n = groups.n_offices
    national = standardized_t(rng, (1, 1, n_days))
    region = standardized_t(rng, (groups.region.max() + 1, n_days))[groups.region][:, None, :]
    area = standardized_t(rng, (groups.area.max() + 1, n_days))[groups.area][:, None, :]
    kc = standardized_t(rng, (groups.kc.max() + 1, n_days))[groups.kc][:, None, :]
    office = standardized_t(rng, (n, 1, n_days))
    idio = standardized_t(rng, (n, n_series, n_days))
    return (
        np.sqrt(loadings.national) * national
        + np.sqrt(loadings.region) * region
        + np.sqrt(loadings.area) * area
        + np.sqrt(loadings.kc) * kc
        + np.sqrt(loadings.office) * office
        + np.sqrt(loadings.idio) * idio
    )


def garch_returns(
    shocks: np.ndarray, daily_vol: np.ndarray, activity: np.ndarray, params: GarchParams = GarchParams()
) -> np.ndarray:
    """GARCH(1,1) scaled returns. `daily_vol` (offices, series) is the long-run volatility of a business day.

    `activity` is (days,) or (series, days): 1 on a full business day, 0 when nothing moves, in between for
    partial activity (variance scales with activity). The variance only updates on days with activity.
    """
    activity = np.asarray(activity, dtype=float)
    long_run_var = daily_vol**2
    omega = long_run_var * (1.0 - params.alpha - params.beta)
    variance = long_run_var.copy()
    out = np.zeros_like(shocks)
    any_activity = activity.reshape(-1, activity.shape[-1]).max(axis=0) > 0
    for t in np.flatnonzero(any_activity):
        weight = activity[..., t]
        eps = np.sqrt(variance) * shocks[..., t]
        out[..., t] = eps * np.sqrt(weight)
        variance = np.where(weight > 0, omega + params.alpha * eps**2 + params.beta * variance, variance)
    return out


def poisson_jumps(
    rng: np.random.Generator,
    annual_intensity: np.ndarray,
    activity: np.ndarray,
    down_share: float,
    down: tuple[float, float],
    up: tuple[float, float],
) -> np.ndarray:
    """Compound-Poisson log jumps (offices, series, days): mostly withdrawals, sometimes large inflows.

    `activity` (days,) scales the jump probability of each day (0 = no jumps).
    """
    activity = np.asarray(activity, dtype=float)
    n_days = activity.shape[-1]
    shape = annual_intensity.shape + (n_days,)
    probability = 1.0 - np.exp(-annual_intensity[..., None] * activity / cfg.BUSINESS_DAYS_PER_YEAR)
    happens = rng.random(shape) < probability
    is_down = rng.random(shape) < down_share
    size = np.where(is_down, rng.normal(*down, size=shape), rng.normal(*up, size=shape))
    return np.where(happens, size, 0.0)


def annual_to_daily_vol(annual_vol: np.ndarray) -> np.ndarray:
    return np.asarray(annual_vol) / np.sqrt(cfg.BUSINESS_DAYS_PER_YEAR)
