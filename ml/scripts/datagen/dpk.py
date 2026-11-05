"""Daily deposit (DPK / Simpanan) series per office."""

from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as cfg
from .frames import collect, wide_frame

DPK_SEGMENTS = [
    "DPK IWS", "CASA IWS", "GIRO IWS", "TABUNGAN", "DEPOSITO IWS",
    "DPK NWS", "CASA NWS", "GIRO NWS", "DEPOSITO NWS",
    "GIRO CORP", "DEPOSITO CORP",
]

# Range of the total deposit base per office type. The UNIT bounds are reversed (low > high);
# numpy still samples between them. Kept as-is so the published CSVs stay reproducible.
BASE_TOTAL_RANGE = {
    cfg.CABANG: (6e11, 1.2e12),
    cfg.KCP: (1.5e11, 3.5e11),
    cfg.UNIT: (6e10, 1.4e10),
    cfg.KANTOR_KAS: (1.5e10, 4e10),
}
CORP_SHARE = {cfg.CABANG: 0.10, cfg.KCP: 0.10, cfg.UNIT: 0.02, cfg.KANTOR_KAS: 0.0}


def _office_series(tipe: str, risk: str, dates: list[str], rng: np.random.RandomState) -> dict[str, np.ndarray]:
    n = len(dates)
    time_trend = 1.0 + np.linspace(0, 0.05, n)
    month_end_spike = np.array([0.03 if int(d.split("-")[2]) >= 25 else 0.0 for d in dates])

    base_total = rng.uniform(*BASE_TOTAL_RANGE[tipe])
    corp_share = CORP_SHARE[tipe]
    noise = rng.normal(1.0, 0.008, n)

    tabungan = base_total * 0.45 * time_trend * (1.0 + month_end_spike) * noise
    giro_nws = base_total * 0.15 * time_trend * (1.0 + month_end_spike * 0.5) * noise
    depo_nws = base_total * 0.20 * time_trend * noise
    giro_corp = base_total * corp_share * time_trend * noise
    depo_corp = base_total * corp_share * time_trend * noise

    # Corporate-deposit anomalies for problematic branches (EWS scenarios).
    if risk == cfg.BERMASALAH and tipe == cfg.CABANG:
        giro_corp[80:120] *= 0.65
        depo_corp[210:240] *= 0.60

    casa_nws = tabungan + giro_nws
    casa_iws = casa_nws + giro_corp
    depo_iws = depo_nws + depo_corp
    return {
        "DPK IWS": casa_iws + depo_iws,
        "CASA IWS": casa_iws,
        "GIRO IWS": giro_nws + giro_corp,
        "TABUNGAN": tabungan,
        "DEPOSITO IWS": depo_iws,
        "DPK NWS": casa_nws + depo_nws,
        "CASA NWS": casa_nws,
        "GIRO NWS": giro_nws,
        "DEPOSITO NWS": depo_nws,
        "GIRO CORP": giro_corp,
        "DEPOSITO CORP": depo_corp,
    }


def generate_dpk(offices: pd.DataFrame, dates: list[str], rng: np.random.RandomState) -> dict[str, pd.DataFrame]:
    """Returns {relative CSV path: DataFrame} for every DPK segment."""
    rows = collect(DPK_SEGMENTS)
    for _, office in offices.iterrows():
        series = _office_series(office["TIPE KANTOR"], office["Risk_Profile"], dates, rng)
        for segment in DPK_SEGMENTS:
            rows[segment].append(np.round(series[segment], 0))

    return {
        f"dpk/dpk_{segment.lower().replace(' ', '_')}_harian.csv": wide_frame(offices, rows[segment], dates)
        for segment in DPK_SEGMENTS
    }
