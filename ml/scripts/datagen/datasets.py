"""Turns a simulation into the published CSV tables (long: one row per series and date), keyed by path relative
to ml/data/."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from . import config as cfg
from .bank_calendar import BankCalendar
from .dpk import DpkResult
from .finance import financial_ratios, ytd_components
from .frames import indicator_frame, series_frame, to_rupiah, wide_frame
from .layout import key_only, to_long
from .loan import LoanResult
from .products import DPK_PRODUCTS, LOAN_SEGMENTS
from .rates import RateScenario
from .rkap import RkapPlan, rkap_frame, rkap_uko_frame
from .scenarios import SCENARIOS, OfficeProfiles

# Published DPK tables as sums of leaf products (IWS = korporasi + retail, NWS = retail only).
DPK_TABLES = {
    "DPK IWS": ["tabungan", "giro_retail", "giro_corp", "depo_retail", "depo_corp"],
    "CASA IWS": ["tabungan", "giro_retail", "giro_corp"],
    "GIRO IWS": ["giro_retail", "giro_corp"],
    "TABUNGAN": ["tabungan"],
    "DEPOSITO IWS": ["depo_retail", "depo_corp"],
    "DPK NWS": ["tabungan", "giro_retail", "depo_retail"],
    "CASA NWS": ["tabungan", "giro_retail"],
    "GIRO NWS": ["giro_retail"],
    "DEPOSITO NWS": ["depo_retail"],
    "GIRO CORP": ["giro_corp"],
    "DEPOSITO CORP": ["depo_corp"],
}
RATE_LABELS = {
    "BI-Rate": "bi_rate",
    "FTP": "ftp",
    "Bunga Tabungan": ("deposit", "tabungan"),
    "Bunga Giro Retail": ("deposit", "giro_retail"),
    "Bunga Giro Korporasi": ("deposit", "giro_corp"),
    "Bunga Deposito Retail": ("deposit", "depo_retail"),
    "Bunga Deposito Korporasi": ("deposit", "depo_corp"),
    "Yield Kredit Mikro": ("loan", "mikro"),
    "Yield Kredit Small": ("loan", "small"),
    "Yield Kredit Konsumer": ("loan", "konsumer"),
    "Yield Kredit Medium": ("loan", "medium"),
}
RATIO_DECIMALS = 6


@dataclass(frozen=True)
class Simulation:
    offices: pd.DataFrame
    calendar: BankCalendar
    rates: RateScenario
    profiles: OfficeProfiles
    dpk: DpkResult
    loans: LoanResult
    finance: object  # FinanceResult
    rkap: RkapPlan


def dpk_tables(sim: Simulation) -> dict[str, pd.DataFrame]:
    leaves = to_rupiah(sim.dpk.balance)
    dates = sim.calendar.labels
    out = {}
    for table, products in DPK_TABLES.items():
        values = leaves[:, [DPK_PRODUCTS.index(p) for p in products], :].sum(axis=1)
        out[f"dpk/dpk_{table.lower().replace(' ', '_')}_harian.csv"] = wide_frame(sim.offices, values, dates)
    return out


def loan_tables(sim: Simulation) -> dict[str, pd.DataFrame]:
    dates = sim.calendar.labels
    out = {}
    for metric, values in (("os", sim.loans.outstanding), ("kol2", sim.loans.kol2), ("npl", sim.loans.npl)):
        segments = to_rupiah(values)
        out[f"loan/loan_{metric}_total_harian.csv"] = wide_frame(sim.offices, segments.sum(axis=1), dates)
        for j, segment in enumerate(LOAN_SEGMENTS):
            out[f"loan/loan_{metric}_{segment}_harian.csv"] = wide_frame(sim.offices, segments[:, j], dates)
    return out


def finance_and_ratio_tables(sim: Simulation) -> dict[str, pd.DataFrame]:
    dates = sim.calendar.labels
    ytd = {name: to_rupiah(values) for name, values in ytd_components(sim.finance, sim.calendar).items()}
    out = {f"finance/finance_{name}_harian.csv": wide_frame(sim.offices, values, dates) for name, values in ytd.items()}

    # Ratios are computed from the published (rounded) components so they can be reproduced from the CSVs.
    dpk_total = to_rupiah(sim.dpk.balance).sum(axis=1).astype(float)
    loan_total = to_rupiah(sim.loans.outstanding).sum(axis=1).astype(float)
    ratios = financial_ratios(
        {k: v.astype(float) for k, v in ytd.items()}, dpk_total, loan_total, sim.profiles.open_day, sim.calendar
    )
    ratios = {name: np.round(values, RATIO_DECIMALS) for name, values in ratios.items()}
    out["ratio/rasio_keuangan_harian.csv"] = indicator_frame(sim.offices, ratios, dates, "INDIKATOR_RASIO")
    return out


def rate_table(sim: Simulation) -> dict[str, pd.DataFrame]:
    series = {}
    for label, source in RATE_LABELS.items():
        if isinstance(source, tuple):
            values = getattr(sim.rates, source[0])[source[1]]
        else:
            values = getattr(sim.rates, source)
        series[label] = np.round(values / 100.0, RATIO_DECIMALS)
    return {"rates/suku_bunga_harian.csv": series_frame(series, sim.calendar.labels, "INDIKATOR")}


def profile_table(sim: Simulation) -> dict[str, pd.DataFrame]:
    """Office lookup: every metadata column plus the ground-truth scenario (for evaluating clustering, not an
    input feature) and the opening date."""
    profile = sim.offices[cfg.META_COLS].copy()
    profile["SKENARIO"] = sim.profiles.scenario
    profile["DESKRIPSI_SKENARIO"] = [SCENARIOS[s].description for s in sim.profiles.scenario]
    profile["TANGGAL_BUKA"] = [sim.calendar.labels[d] for d in sim.profiles.open_day]
    return {cfg.PROFILE_TABLE: profile}


def rkap_table(sim: Simulation) -> dict[str, pd.DataFrame]:
    """Monthly RKAP targets per area and per office, grown from the rounded balances the DPK and loan tables publish."""
    dpk = to_rupiah(sim.dpk.balance)
    balances = {
        "DPK IWS": dpk[:, [DPK_PRODUCTS.index(p) for p in DPK_TABLES["DPK IWS"]], :].sum(axis=1),
        "DPK NWS": dpk[:, [DPK_PRODUCTS.index(p) for p in DPK_TABLES["DPK NWS"]], :].sum(axis=1),
        "TOTAL OS": to_rupiah(sim.loans.outstanding).sum(axis=1),
    }
    return {
        cfg.RKAP_TABLE: rkap_frame(sim.rkap, sim.offices, sim.calendar, balances),
        cfg.RKAP_UKO_TABLE: rkap_uko_frame(sim.rkap, sim.offices, sim.calendar, balances),
    }


TABLE_BUILDERS = (dpk_tables, loan_tables, finance_and_ratio_tables, rate_table, profile_table, rkap_table)


def build_wide_tables(sim: Simulation) -> dict[str, pd.DataFrame]:
    """Every table in wide form (one column per date); the lookup tables have no dates."""
    tables: dict[str, pd.DataFrame] = {}
    for build in TABLE_BUILDERS:
        tables.update(build(sim))
    return tables


def build_tables(sim: Simulation) -> dict[str, pd.DataFrame]:
    """Every table as published: daily tables long and key-only (Kode uker [+ indicator], TANGGAL, NILAI), office
    metadata only in the profile; lookup tables as built."""
    return {
        path: t if path in cfg.LOOKUP_TABLES else to_long(key_only(t)) for path, t in build_wide_tables(sim).items()
    }
