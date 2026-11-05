"""Daily loan series per office: outstanding (OS), special mention (KOL2) and NPL."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg
from .frames import collect, wide_frame

LOAN_SEGMENTS = ["total", "mikro", "small", "konsumer", "medium"]
LOAN_METRICS = ["os", "kol2", "npl"]
LOAN_KEYS = [f"{metric}_{segment}" for metric in LOAN_METRICS for segment in LOAN_SEGMENTS]

# Outstanding base per segment and office type (KANTOR KAS has no loans).
OS_BASE = {
    cfg.CABANG: {"mikro": 2.5e11, "small": 3.5e11, "konsumer": 1.8e11, "medium": 4.5e11},
    cfg.KCP: {"mikro": 9e10, "small": 1.2e11, "konsumer": 6e10, "medium": 0.0},
    cfg.UNIT: {"mikro": 1.1e11, "small": 0.0, "konsumer": 2.5e10, "medium": 0.0},
    cfg.KANTOR_KAS: {"mikro": 0.0, "small": 0.0, "konsumer": 0.0, "medium": 0.0},
}

# (KOL2 rate range, NPL rate range) per risk profile.
RATE_RANGE = {
    cfg.SEHAT: ((0.025, 0.035), (0.012, 0.018)),
    cfg.AGAK_RAWAN: ((0.040, 0.055), (0.028, 0.035)),
    cfg.BERMASALAH: ((0.058, 0.075), (0.048, 0.062)),
}


def _office_series(tipe: str, risk: str, n: int, rng: np.random.RandomState) -> dict[str, np.ndarray]:
    noise = rng.normal(1.0, 0.003, n)
    growth = 1.0 + np.linspace(0, 0.04, n)

    outstanding = {
        segment: base * growth * noise if base > 0 else np.zeros(n)
        for segment, base in OS_BASE[tipe].items()
    }
    outstanding = {"total": sum(outstanding.values()), **outstanding}

    kol2_range, npl_range = RATE_RANGE[risk]
    kol2_rate = rng.uniform(*kol2_range)
    npl_rate = rng.uniform(*npl_range)
    if risk == cfg.BERMASALAH:
        # Deteriorating loan quality over the year.
        kol2_rates = kol2_rate * (1.0 + np.linspace(0, 0.3, n))
        npl_rates = npl_rate * (1.0 + np.linspace(0, 0.4, n))
    else:
        kol2_rates, npl_rates = np.full(n, kol2_rate), np.full(n, npl_rate)

    series = {}
    for segment in LOAN_SEGMENTS:
        series[f"os_{segment}"] = outstanding[segment]
        series[f"kol2_{segment}"] = outstanding[segment] * kol2_rates
        series[f"npl_{segment}"] = outstanding[segment] * npl_rates
    return series


def generate_loan(offices: pd.DataFrame, dates: list[str], rng: np.random.RandomState) -> dict[str, pd.DataFrame]:
    """Returns {relative CSV path: DataFrame} for every loan metric x segment."""
    rows = collect(LOAN_KEYS)
    for _, office in offices.iterrows():
        series = _office_series(office["TIPE KANTOR"], office["Risk_Profile"], len(dates), rng)
        for key in LOAN_KEYS:
            rows[key].append(np.round(series[key], 0))

    return {f"loan/loan_{key}_harian.csv": wide_frame(offices, rows[key], dates) for key in LOAN_KEYS}
