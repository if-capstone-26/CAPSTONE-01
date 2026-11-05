"""Daily financial ratios per office (COF, COC, CIR, BOPO) as decimal fractions."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg

INDICATORS = ["COF (%)", "COC (%)", "CIR (%)", "BOPO (%)"]
INDICATOR_COL = "INDIKATOR_RASIO"

COC_RANGE = {cfg.SEHAT: ((0.025, 0.029), 0.0003), cfg.AGAK_RAWAN: ((0.030, 0.034), 0.0004)}
BOPO_RANGE = {cfg.SEHAT: (0.71, 0.74), cfg.AGAK_RAWAN: (0.75, 0.78), cfg.BERMASALAH: (0.79, 0.835)}


def _flat_with_noise(rng: np.random.RandomState, low: float, high: float, sigma: float, n: int) -> np.ndarray:
    level = rng.uniform(low, high)
    return np.full(n, level) + rng.normal(0, sigma, n)


def _indicator_series(indicator: str, tipe: str, risk: str, n: int, rng: np.random.RandomState) -> np.ndarray:
    if indicator == "COF (%)":
        return _flat_with_noise(rng, 0.032, 0.036, 0.0005, n)
    if indicator == "COC (%)":
        if tipe == cfg.KANTOR_KAS:
            return np.zeros(n)
        if risk in COC_RANGE:
            (low, high), sigma = COC_RANGE[risk]
            return _flat_with_noise(rng, low, high, sigma, n)
        return rng.uniform(0.036, 0.042) * (1.0 + np.linspace(0, 0.2, n))  # rising credit cost
    if indicator == "CIR (%)":
        return _flat_with_noise(rng, 0.39, 0.43, 0.002, n)
    low, high = BOPO_RANGE[risk]
    return _flat_with_noise(rng, low, high, 0.003, n)


def generate_ratio(offices: pd.DataFrame, dates: list[str], rng: np.random.RandomState) -> dict[str, pd.DataFrame]:
    """Returns {relative CSV path: DataFrame}; long by indicator, wide by date."""
    meta_rows, value_rows = [], []
    for _, office in offices.iterrows():
        for indicator in INDICATORS:
            series = _indicator_series(indicator, office["TIPE KANTOR"], office["Risk_Profile"], len(dates), rng)
            meta_rows.append({**office[cfg.META_COLS].to_dict(), INDICATOR_COL: indicator})
            value_rows.append(np.round(np.clip(series, 0.0, 1.0), 4))

    frame = pd.concat(
        [pd.DataFrame(meta_rows), pd.DataFrame(np.vstack(value_rows), columns=dates)],
        axis=1,
    )
    return {"ratio/rasio_keuangan_harian.csv": frame}
