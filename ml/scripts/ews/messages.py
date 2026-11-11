"""Turns detected episodes into the Indonesian alert payload sent to the backend."""

from __future__ import annotations

import pandas as pd

from .config import METRICS, SEVERITY_NAMES, Metric
from .rules import Episode

MONTHS = ("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
BY_CODE = {metric.code: metric for metric in METRICS}


def short_date(day: pd.Timestamp) -> str:
    """Formats a date such as 6 Okt."""
    return f"{day.day} {MONTHS[day.month - 1]}"


def number(value: float, digits: int = 1) -> str:
    """Formats a number with the Indonesian decimal comma."""
    return f"{value:.{digits}f}".replace(".", ",")


def percent(fraction: float, digits: int = 1) -> str:
    """Formats a fraction as a percentage."""
    return f"{number(fraction * 100, digits)}%"


def band_text(metric: Metric, episode: Episode) -> tuple[str, str]:
    """Describes a move outside the volatility band."""
    verb = "turun" if metric.higher_is_better else "naik"
    title = f"{metric.label} {verb} tajam: terdeteksi {short_date(episode.start)}"
    description = (
        f"Pergerakan harian {number(episode.z_score)}σ melebihi kebiasaan "
        f"(volatilitas EWMA {percent(episode.sigma_ewma, 2)}, "
        f"rolling {percent(episode.sigma_rolling, 2)})."
    )
    return title, description


def drift_text(metric: Metric, episode: Episode) -> tuple[str, str]:
    """Describes a sustained breach of a limit."""
    since = short_date(episode.start)
    if episode.peak_drop is not None:
        title = f"{metric.label} turun {percent(episode.peak_drop)} dari puncak 60 hari"
        return title, f"Rata-rata 20 hari terus menurun dan melewati batas internal sejak {since}."
    title = f"{metric.label} {percent(episode.value)} melewati batas {percent(episode.limit)}"
    return title, f"Berada di atas batas internal sejak {since}."


def history_text(metric: Metric, episode: Episode) -> tuple[str, str]:
    """Describes a value outside its 12-month μ ± σ status band."""
    since = short_date(episode.start)
    sigmas = f"{number(episode.z_score)}σ"
    if metric.higher_is_better:
        gap = 1 - episode.value / episode.mean
        title = f"{metric.label} {percent(gap)} di bawah rata-rata 12 bulan"
        return title, f"Berada {sigmas} di bawah rata-rata 12 bulan terakhir sejak {since}."
    title = f"{metric.label} {percent(episode.value)} di atas rata-rata 12 bulan {percent(episode.mean)}"
    return title, f"Berada {sigmas} di atas rata-rata 12 bulan terakhir sejak {since}."


def regime_text(metric: Metric, episode: Episode) -> tuple[str, str]:
    """Describes a high-volatility regime from GARCH."""
    title = f"Volatilitas {metric.label} sedang tinggi"
    description = (
        f"Varians kondisional GARCH di atas persentil 95 riwayatnya sejak {short_date(episode.start)}."
    )
    return title, description


def forecast_text(metric: Metric, episode: Episode) -> tuple[str, str]:
    """Describes a limit likely to be crossed on the next business day."""
    chance = f"peluang {episode.probability * 100:.0f}%"
    if episode.peak_drop is not None:
        title = f"{metric.label} berpotensi turun lebih dari {percent(episode.peak_drop, 0)} dari puncak"
    else:
        title = f"{metric.label} berpotensi melewati batas {percent(episode.limit)}"
    return f"{title} ({chance})", "Perkiraan untuk hari kerja berikutnya, dari tren dan volatilitas GARCH."


TEXT_BY_RULE = {
    "history": history_text,
    "band": band_text,
    "drift": drift_text,
    "regime": regime_text,
    "forecast": forecast_text,
}


def clean(value: float | None) -> float | None:
    """Rounds optional numbers for the JSON payload."""
    return None if value is None else round(value, 6)


def to_payload(episode: Episode, as_of: pd.Timestamp) -> dict:
    """Builds the JSON object for one alert; it is active only if it still holds on the run date."""
    metric = BY_CODE[episode.metric]
    title, description = TEXT_BY_RULE[episode.rule](metric, episode)
    return {
        "ukoCode": str(episode.office),
        "metric": episode.metric,
        "rule": episode.rule,
        "severity": SEVERITY_NAMES[episode.level],
        "detectedOn": str(episode.start.date()),
        "lastSeenOn": str(episode.end.date()),
        "isActive": bool(episode.end == as_of),
        "title": title,
        "description": description,
        "value": clean(episode.value),
        "zScore": clean(episode.z_score),
        "sigmaEwma": clean(episode.sigma_ewma),
        "sigmaRolling": clean(episode.sigma_rolling),
    }
