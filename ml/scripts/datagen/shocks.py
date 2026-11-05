"""Stochastic building blocks: hierarchical fat-tailed shocks, GARCH(1,1) volatility and jumps.

Daily log-returns are built as   r_t = sigma_t * z_t + J_t, where
  z_t      ~ standardized Student-t, mixed from nested factors (national > region > area > KC > office > series),
  sigma_t  follows GARCH(1,1) and also reacts to jumps, giving volatility clustering,
  J_t      compound-Poisson jumps whose probability rises with the current volatility (jumps cluster too).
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
    jump_alpha: float = 0.03  # variance reaction to a jump: a large withdrawal starts a volatile period
    jump_excitation: float = 1.0  # jump probability scales with (variance / long-run variance) ** this
    max_excitation: float = 4.0  # cap on that variance ratio


@dataclass(frozen=True)
class JumpDraws:
    """Pre-drawn jump randomness (offices, series, days); whether a jump happens is decided inside GARCH."""

    annual_intensity: np.ndarray  # (offices, series) jumps per year at long-run volatility
    uniform: np.ndarray
    size: np.ndarray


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
    shocks: np.ndarray,
    daily_vol: np.ndarray,
    activity: np.ndarray,
    jumps: JumpDraws | None = None,
    params: GarchParams = GarchParams(),
) -> np.ndarray:
    """GARCH(1,1) scaled returns plus volatility-excited jumps. `daily_vol` (offices, series) is the long-run
    volatility of a business day.

    `activity` is (days,) or (series, days): 1 on a full business day, 0 when nothing moves, in between for
    partial activity (variance and jump probability scale with activity). The variance only updates on days
    with activity. A jump feeds back into the variance, and a high variance makes the next jump more likely,
    so large moves come in clusters instead of drowning the GARCH clustering.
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
        jump = np.zeros_like(eps)
        if jumps is not None:
            excitation = np.minimum(variance / long_run_var, params.max_excitation) ** params.jump_excitation
            probability = 1.0 - np.exp(-jumps.annual_intensity * excitation * weight / cfg.BUSINESS_DAYS_PER_YEAR)
            jump = np.where(jumps.uniform[..., t] < probability, jumps.size[..., t], 0.0)
        out[..., t] = eps * np.sqrt(weight) + jump
        updated = omega + params.alpha * eps**2 + params.jump_alpha * jump**2 + params.beta * variance
        variance = np.where(weight > 0, updated, variance)
    return out


def draw_jumps(
    rng: np.random.Generator,
    annual_intensity: np.ndarray,
    n_days: int,
    down_share: float,
    down: tuple[float, float],
    up: tuple[float, float],
) -> JumpDraws:
    """Compound-Poisson jump randomness: mostly withdrawals, sometimes large inflows (normal log sizes)."""
    shape = annual_intensity.shape + (n_days,)
    uniform = rng.random(shape)
    is_down = rng.random(shape) < down_share
    size = np.where(is_down, rng.normal(*down, size=shape), rng.normal(*up, size=shape))
    return JumpDraws(annual_intensity=annual_intensity, uniform=uniform, size=size)


def annual_to_daily_vol(annual_vol: np.ndarray) -> np.ndarray:
    return np.asarray(annual_vol) / np.sqrt(cfg.BUSINESS_DAYS_PER_YEAR)
