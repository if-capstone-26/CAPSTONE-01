"""Alert rules: 12-month μ ± σ status, volatility band, slow-drift limits and GARCH regime."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from .config import (
    BAND_CRITICAL,
    BAND_WARNING,
    CEILING_DAYS,
    CRITICAL,
    DRIFT_MERGE_GAP,
    FORECAST_ALERT_PROBABILITY,
    GARCH_QUANTILE_MIN_OBS,
    GARCH_REGIME_QUANTILE,
    HISTORY_CRITICAL,
    HISTORY_DAYS,
    HISTORY_MIN_OBS,
    HISTORY_WARNING,
    INFO,
    METRICS,
    PEAK_SMOOTHING_DAYS,
    PEAK_WINDOW,
    WARNING,
    Metric,
)
from .forecast import Forecast, backtest, forecast_metric
from .volatility import ewma_sigma, garch_variance, log_returns, rolling_sigma


@dataclass(frozen=True)
class Episode:
    office: int
    metric: str
    rule: str
    level: int
    start: pd.Timestamp
    end: pd.Timestamp
    value: float
    z_score: float | None = None
    sigma_ewma: float | None = None
    sigma_rolling: float | None = None
    peak_drop: float | None = None
    limit: float | None = None
    probability: float | None = None
    mean: float | None = None


def history_levels(metric: Metric, levels: pd.DataFrame) -> tuple[pd.DataFrame, ...]:
    """Grades each day against the mean and σ of the previous 12 months, in the adverse direction."""
    window = levels.rolling(f"{HISTORY_DAYS}D", min_periods=HISTORY_MIN_OBS)
    mean, sigma = window.mean().shift(1), window.std().shift(1)
    adverse = mean - levels if metric.higher_is_better else levels - mean
    z_score = adverse / sigma.where(sigma > 0)
    graded = pd.DataFrame(0, index=levels.index, columns=levels.columns)
    graded[z_score >= HISTORY_WARNING] = WARNING
    graded[z_score >= HISTORY_CRITICAL] = CRITICAL
    return graded, z_score, mean


def band_levels(metric: Metric, levels: pd.DataFrame) -> tuple[pd.DataFrame, ...]:
    """Grades each day's adverse move against both volatility estimates; both must agree."""
    returns = log_returns(levels)
    sigma_e, sigma_r = ewma_sigma(returns), rolling_sigma(returns)
    adverse = -returns if metric.higher_is_better else returns
    z_ewma, z_rolling = adverse / sigma_e, adverse / sigma_r
    agreed = np.minimum(z_ewma, z_rolling)
    graded = pd.DataFrame(0, index=levels.index, columns=levels.columns)
    graded[agreed >= BAND_WARNING] = WARNING
    graded[agreed >= BAND_CRITICAL] = CRITICAL
    return graded, z_ewma, sigma_e, sigma_r


def ceiling_levels(metric: Metric, levels: pd.DataFrame) -> pd.DataFrame:
    """Grades days whose ratio has stayed above the metric's ceilings for CEILING_DAYS."""
    sustained = levels.rolling(CEILING_DAYS, min_periods=CEILING_DAYS).min()
    graded = pd.DataFrame(0, index=levels.index, columns=levels.columns)
    graded[sustained > metric.ceiling_warning] = WARNING
    if metric.ceiling_critical is not None:
        graded[sustained > metric.ceiling_critical] = CRITICAL
    return graded


def peak_drop(levels: pd.DataFrame) -> pd.DataFrame:
    """Share lost from the recent peak, on a moving average that hides month-end swings."""
    smooth = levels.rolling(PEAK_SMOOTHING_DAYS, min_periods=PEAK_SMOOTHING_DAYS).mean()
    peak = smooth.rolling(PEAK_WINDOW, min_periods=PEAK_WINDOW).max()
    return 1 - smooth / peak


def peak_drop_levels(metric: Metric, drop: pd.DataFrame) -> pd.DataFrame:
    """Grades days whose balance fell too far below its recent peak."""
    graded = pd.DataFrame(0, index=drop.index, columns=drop.columns)
    graded[drop > metric.peak_drop_warning] = WARNING
    graded[drop > metric.peak_drop_critical] = CRITICAL
    return graded


def regime_levels(variance: pd.Series) -> pd.Series:
    """Flags days whose variance exceeds the running quantile of its own past."""
    threshold = (
        variance.expanding(min_periods=GARCH_QUANTILE_MIN_OBS)
        .quantile(GARCH_REGIME_QUANTILE)
        .shift(1)
    )
    return (variance > threshold).astype(int) * INFO


def spans(graded: np.ndarray, merge_gap: int) -> list[tuple[int, int, int]]:
    """Groups graded days into (start, end, level) spans; a rise in level opens a new span."""
    found: list[tuple[int, int, int]] = []
    start = end = level = -1
    for day in np.flatnonzero(graded > 0):
        current = int(graded[day])
        if level > 0 and day - end - 1 <= merge_gap and current <= level:
            end = int(day)
            continue
        if level > 0:
            found.append((start, end, level))
        start = end = int(day)
        level = current
    if level > 0:
        found.append((start, end, level))
    return found


def band_episodes(metric: Metric, levels: pd.DataFrame) -> list[Episode]:
    """Collects consecutive band breaches for every office."""
    graded, z_ewma, sigma_e, sigma_r = band_levels(metric, levels)
    days = levels.index
    episodes = []
    for office in levels.columns:
        for start, end, level in spans(graded[office].to_numpy(), merge_gap=0):
            episodes.append(
                Episode(
                    int(office), metric.code, "band", level, days[start], days[end],
                    float(levels[office].iloc[end]),
                    z_score=float(z_ewma[office].iloc[start]),
                    sigma_ewma=float(sigma_e[office].iloc[start]),
                    sigma_rolling=float(sigma_r[office].iloc[start]),
                )
            )
    return episodes


def drift_episodes(metric: Metric, levels: pd.DataFrame) -> list[Episode]:
    """Collects sustained limit breaches for every office."""
    is_ceiling = metric.ceiling_warning is not None
    drop = None if is_ceiling else peak_drop(levels)
    graded = ceiling_levels(metric, levels) if is_ceiling else peak_drop_levels(metric, drop)
    days = levels.index
    episodes = []
    for office in levels.columns:
        for start, end, level in spans(graded[office].to_numpy(), DRIFT_MERGE_GAP):
            limit = None
            if is_ceiling:
                limit = metric.ceiling_critical if level == CRITICAL else metric.ceiling_warning
            episodes.append(
                Episode(
                    int(office), metric.code, "drift", level, days[start], days[end],
                    float(levels[office].iloc[end]),
                    peak_drop=None if is_ceiling else float(drop[office].iloc[end]),
                    limit=limit,
                )
            )
    return episodes


def history_episodes(metric: Metric, levels: pd.DataFrame) -> list[Episode]:
    """Collects spans outside the 12-month μ ± σ status bands; each takes its latest day's level."""
    graded, z_score, mean = history_levels(metric, levels)
    days = levels.index
    episodes = []
    for office in levels.columns:
        office_levels = graded[office].to_numpy()
        for start, end, _ in spans(office_levels, DRIFT_MERGE_GAP):
            episodes.append(
                Episode(
                    int(office), metric.code, "history", int(office_levels[end]),
                    days[start], days[end],
                    float(levels[office].iloc[end]),
                    z_score=float(z_score[office].iloc[end]),
                    mean=float(mean[office].iloc[end]),
                )
            )
    return episodes


def regime_episodes(metric: Metric, levels: pd.DataFrame) -> tuple[list[Episode], int, int]:
    """Fits GARCH per office and collects high-volatility regimes, counting fits and failures."""
    returns = log_returns(levels)
    episodes, fitted, failed = [], 0, 0
    for office in levels.columns:
        if returns[office].notna().sum() == 0:
            continue
        variance = garch_variance(returns[office])
        if variance is None:
            failed += 1
            continue
        fitted += 1
        graded = regime_levels(variance)
        days = graded.index
        for start, end, level in spans(graded.to_numpy(), DRIFT_MERGE_GAP):
            episodes.append(
                Episode(
                    int(office), metric.code, "regime", level, days[start], days[end],
                    float(levels[office].loc[days[end]]),
                )
            )
    return episodes, fitted, failed


def forecast_episodes(metric: Metric, forecast: Forecast) -> list[Episode]:
    """Warns on the latest day about offices likely to cross a limit they are still inside."""
    today = forecast.probability.index[-1]
    chances = forecast.probability.loc[today]
    likely = (chances >= FORECAST_ALERT_PROBABILITY) & ~forecast.breached.loc[today]
    is_ceiling = metric.ceiling_warning is not None
    return [
        Episode(
            int(office), metric.code, "forecast", WARNING, today, today,
            float(forecast.limit.at[today, office]),
            limit=metric.ceiling_warning if is_ceiling else None,
            peak_drop=None if is_ceiling else metric.peak_drop_warning,
            probability=float(chances[office]),
        )
        for office in chances.index[likely]
    ]


def merge_duplicates(episodes: list[Episode]) -> list[Episode]:
    """Drops CKPN band alerts on days CoC already alerts, since CoC is CKPN over average loans."""
    coc_days = {
        (episode.office, day)
        for episode in episodes
        if episode.metric == "coc" and episode.rule == "band"
        for day in pd.date_range(episode.start, episode.end)
    }
    return [
        episode
        for episode in episodes
        if not (
            episode.metric == "ckpn"
            and episode.rule == "band"
            and (episode.office, episode.start) in coc_days
        )
    ]


def detect(series: dict[str, pd.DataFrame], with_garch: bool = True) -> tuple[list[Episode], dict]:
    """Runs every rule over every metric and returns the episodes with GARCH fit statistics."""
    episodes: list[Episode] = []
    stats = {"fitted": 0, "failed": 0, "backtest": {}}
    for metric in METRICS:
        levels = series[metric.code]
        if metric.historical:
            episodes += history_episodes(metric, levels)
        episodes += band_episodes(metric, levels)
        if metric.ceiling_warning is not None or metric.peak_drop_warning is not None:
            episodes += drift_episodes(metric, levels)
        if with_garch:
            regime, fitted, failed = regime_episodes(metric, levels)
            episodes += regime
            stats["fitted"] += fitted
            stats["failed"] += failed
            if metric.ceiling_warning is not None or metric.peak_drop_warning is not None:
                forecast = forecast_metric(metric, levels)
                episodes += forecast_episodes(metric, forecast)
                stats["fitted"] += forecast.fitted
                stats["failed"] += forecast.failed
                stats["backtest"][metric.label] = backtest(forecast)
    return merge_duplicates(episodes), stats
