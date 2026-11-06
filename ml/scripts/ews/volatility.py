"""Volatility estimators: rolling standard deviation, EWMA and GARCH(1,1)."""

from __future__ import annotations

import warnings
from dataclasses import dataclass

import numpy as np
import pandas as pd
from arch import arch_model

from .config import EWMA_LAMBDA, GARCH_MIN_OBS, ROLLING_WINDOW

GARCH_SCALE = 100.0


@dataclass(frozen=True)
class GarchFit:
    variance: pd.Series
    next_variance: pd.Series


def log_returns(levels: pd.DataFrame) -> pd.DataFrame:
    """Computes r_t = ln(S_t / S_t-1)."""
    return np.log(levels).diff()


def rolling_sigma(returns: pd.DataFrame) -> pd.DataFrame:
    """Equal-weight standard deviation of the previous n returns, usable as the band for day t."""
    sigma = returns.rolling(ROLLING_WINDOW, min_periods=ROLLING_WINDOW).std().shift(1)
    return sigma.where(sigma > 0)


def ewma_next_variance(returns: pd.DataFrame) -> pd.DataFrame:
    """EWMA variance known at the close of day t, which is the forecast for day t+1."""
    return (returns**2).ewm(
        alpha=1 - EWMA_LAMBDA, adjust=False, min_periods=ROLLING_WINDOW
    ).mean()


def ewma_sigma(returns: pd.DataFrame) -> pd.DataFrame:
    """RiskMetrics volatility: sigma2_t = lambda sigma2_t-1 + (1 - lambda) r2_t-1."""
    sigma = np.sqrt(ewma_next_variance(returns)).shift(1)
    return sigma.where(sigma > 0)


def fit_garch(returns: pd.Series) -> GarchFit | None:
    """Fits GARCH(1,1) by MLE, returning None when the series cannot be fitted."""
    sample = returns.dropna()
    if len(sample) < GARCH_MIN_OBS or sample.std() == 0:
        return None
    model = arch_model(sample * GARCH_SCALE, mean="Zero", vol="GARCH", p=1, q=1, rescale=False)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            fit = model.fit(disp="off", show_warning=False)
    except (ValueError, np.linalg.LinAlgError):
        return None
    if fit.convergence_flag != 0:
        return None
    scaled = sample * GARCH_SCALE
    variance = fit.conditional_volatility**2
    omega, alpha, beta = fit.params["omega"], fit.params["alpha[1]"], fit.params["beta[1]"]
    next_variance = omega + alpha * scaled**2 + beta * variance
    return GarchFit(variance / GARCH_SCALE**2, next_variance / GARCH_SCALE**2)


def garch_variance(returns: pd.Series) -> pd.Series | None:
    """Returns the fitted conditional variance, or None when GARCH cannot be fitted."""
    fit = fit_garch(returns)
    return None if fit is None else fit.variance
