"""Next-day breach forecast: the chance each limit is crossed on day T, estimated on day T-1."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy.stats import norm

from .config import (
    FORECAST_ALERT_PROBABILITY,
    FORECAST_TREND_DAYS,
    PEAK_SMOOTHING_DAYS,
    PEAK_WINDOW,
    Metric,
)
from .volatility import ewma_next_variance, fit_garch, log_returns


@dataclass(frozen=True)
class Forecast:
    probability: pd.DataFrame
    breached: pd.DataFrame
    limit: pd.DataFrame
    fitted: int
    failed: int


def monitored_level(metric: Metric, levels: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Returns the series the drift rule watches and the limit it must stay within."""
    if metric.ceiling_warning is not None:
        limit = pd.DataFrame(metric.ceiling_warning, index=levels.index, columns=levels.columns)
        return levels, limit
    smooth = levels.rolling(PEAK_SMOOTHING_DAYS, min_periods=PEAK_SMOOTHING_DAYS).mean()
    peak = smooth.rolling(PEAK_WINDOW, min_periods=PEAK_WINDOW).max()
    return smooth, peak * (1 - metric.peak_drop_warning)


def next_day_variance(returns: pd.DataFrame) -> tuple[pd.DataFrame, int, int]:
    """Forecasts tomorrow's variance per office with GARCH, using EWMA where GARCH cannot fit."""
    variance = ewma_next_variance(returns)
    fitted = failed = 0
    for office in returns.columns:
        if returns[office].notna().sum() == 0:
            continue
        fit = fit_garch(returns[office])
        if fit is None:
            failed += 1
            continue
        fitted += 1
        variance.loc[fit.next_variance.index, office] = fit.next_variance
    return variance, fitted, failed


def breach_probability(
    metric: Metric,
    level: pd.DataFrame,
    limit: pd.DataFrame,
    trend: pd.DataFrame,
    variance: pd.DataFrame,
) -> pd.DataFrame:
    """Chance that tomorrow's lognormal level ends beyond the limit, row t forecasting t+1."""
    gap = (np.log(limit / level) - trend) / np.sqrt(variance.where(variance > 0))
    chance = norm.cdf(gap) if metric.higher_is_better else norm.sf(gap)
    return pd.DataFrame(chance, index=level.index, columns=level.columns).where(gap.notna())


def forecast_metric(metric: Metric, levels: pd.DataFrame) -> Forecast:
    """Builds the daily breach probabilities for one metric, for the alert and the backtest."""
    level, limit = monitored_level(metric, levels)
    returns = log_returns(level)
    trend = returns.ewm(span=FORECAST_TREND_DAYS, min_periods=FORECAST_TREND_DAYS).mean()
    variance, fitted, failed = next_day_variance(returns)
    breached = level < limit if metric.higher_is_better else level > limit
    probability = breach_probability(metric, level, limit, trend, variance)
    return Forecast(probability, breached, limit, fitted, failed)


def backtest(forecast: Forecast, threshold: float = FORECAST_ALERT_PROBABILITY) -> dict:
    """Scores one-day-ahead warnings against offices that were inside the limit the day before."""
    known = forecast.probability.notna()
    inside = ~forecast.breached & known
    crossed = forecast.breached.shift(-1, fill_value=False) & inside
    crossed = crossed.iloc[:-1]
    warned = (forecast.probability >= threshold).iloc[:-1] & inside.iloc[:-1]
    hits = int((warned & crossed).to_numpy().sum())
    warnings = int(warned.to_numpy().sum())
    crossings = int(crossed.to_numpy().sum())
    days = int(inside.iloc[:-1].to_numpy().sum())
    return {
        "warnings": warnings,
        "hits": hits,
        "crossings": crossings,
        "base_rate": crossings / days if days else 0.0,
        "precision": hits / warnings if warnings else 0.0,
        "recall": hits / crossings if crossings else 0.0,
    }
