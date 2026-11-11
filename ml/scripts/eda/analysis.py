"""Domain-level analyses built on `data` and `stats`: integrity checks, compositions, calendar effects,
the Kol-2 -> NPL lag and the per-scenario fingerprint."""

from __future__ import annotations

import numpy as np
import pandas as pd
from statsmodels.tsa.stattools import adfuller

from datagen import config as cfg
from ews.series import annualised

from . import stats as st
from .data import (
    CASA_TOTAL, DPK_PRODUCTS, FINANCE_ITEMS, LOAN_SEGMENTS, RATIO_INDICATORS, EdaData, calendar_frame,
)


# ---- data quality -------------------------------------------------------------------------------------------
def integrity_checks(data: EdaData) -> pd.DataFrame:
    """Accounting identities and value rules, each with the number of violating office-days."""
    dpk = data.dpk()
    leaves = sum(data.dpk(p) for p in DPK_PRODUCTS)
    casa = data.frame(CASA_TOTAL)
    casa_parts = data.dpk("Tabungan") + data.dpk("Giro Retail") + data.dpk("Giro Korporasi")
    os_total = data.loan()
    os_parts = sum(data.loan("os", s) for s in LOAN_SEGMENTS)
    npl, kol2 = data.loan("npl"), data.loan("kol2")
    balances = [data.frame(path) for path in data.tables if path.startswith(("dpk/", "loan/"))]
    checks = {
        "DPK = tabungan + giro + deposito": ((dpk - leaves).abs() > 1).sum().sum(),
        "CASA = tabungan + giro": ((casa - casa_parts).abs() > 1).sum().sum(),
        "OS total = mikro + small + konsumer + medium": ((os_total - os_parts).abs() > 1).sum().sum(),
        "Kol-2 + NPL <= OS": (kol2 + npl > os_total + 1).sum().sum(),
        "Saldo tidak negatif (semua tabel DPK & kredit)": sum(int((b < 0).sum().sum()) for b in balances),
        "Kode uker unik": data.tables["meta/uko_profile.csv"]["Kode uker"].duplicated().sum(),
        "Rasio bernilai tepat 0": sum(int((data.ratio(r) == 0).sum().sum()) for r in RATIO_INDICATORS),
    }
    table = pd.DataFrame({"pelanggaran": pd.Series(checks).astype(int)})
    table["status"] = np.where(table["pelanggaran"] == 0, "OK", "PERIKSA")
    return table


def ratio_missing(data: EdaData) -> pd.DataFrame:
    """Share of NaN per office type (rows) and ratio (columns)."""
    office_type = data.profile["TIPE KANTOR"]
    return pd.DataFrame(
        {r: data.ratio(r).isna().mean().groupby(office_type).mean() for r in RATIO_INDICATORS}
    ).reindex([t for t in ["CABANG", "KCP", "UNIT", "KANTOR KAS", "REGIONAL OFFICE"] if t in set(office_type)])


# ---- compositions ------------------------------------------------------------------------------------------
def dpk_composition(data: EdaData) -> pd.DataFrame:
    """Bank-wide balance of each leaf deposit product per day."""
    return pd.DataFrame({p: data.dpk(p).sum(axis=1) for p in DPK_PRODUCTS})


def loan_composition(data: EdaData) -> pd.DataFrame:
    return pd.DataFrame({s.capitalize(): data.loan("os", s).sum(axis=1) for s in LOAN_SEGMENTS})


def segment_quality(data: EdaData, day=None) -> pd.DataFrame:
    """Aggregated Kol-2 and NPL share per loan segment on one day (default: last day)."""
    rows = {}
    for segment in LOAN_SEGMENTS:
        os_ = data.loan("os", segment).sum(axis=1)
        idx = os_.index[-1] if day is None else pd.Timestamp(day)
        rows[segment.capitalize()] = {
            "OS": os_[idx],
            "Kol-2": data.loan("kol2", segment).sum(axis=1)[idx] / os_[idx],
            "NPL": data.loan("npl", segment).sum(axis=1)[idx] / os_[idx],
        }
    return pd.DataFrame(rows).T


def income_statement(data: EdaData, day: str) -> pd.Series:
    """Bank-wide YTD P&L on a day, ordered for a waterfall (positive = income)."""
    total = {k: data.finance_ytd(k).loc[day].sum() for k in FINANCE_ITEMS}
    return pd.Series(
        {
            "Pendapatan bunga": total["Pendapatan bunga"],
            "Fee based income": total["Fee based income"],
            "Beban bunga": -total["Beban bunga"],
            "Beban non-bunga": -total["Beban non-bunga"],
            "Beban CKPN": -total["Beban CKPN"],
        }
    )


def aggregated_ratios(data: EdaData, by: pd.Series) -> pd.DataFrame:
    """Ratios of a group computed from summed components (the correct way), on the last day."""
    day = data.dates[-1]
    sums = {k: data.finance_ytd(k).loc[day].groupby(by).sum() for k in FINANCE_ITEMS}
    days = day.dayofyear
    avg_dpk = data.dpk().loc[str(day.year)].mean().groupby(by).sum()
    avg_os = data.loan().loc[str(day.year)].mean().groupby(by).sum()
    nii = sums["Pendapatan bunga"] - sums["Beban bunga"]
    return pd.DataFrame(
        {
            "COF": sums["Beban bunga"] * 365 / days / avg_dpk.where(avg_dpk > 0),
            "COC": sums["Beban CKPN"] * 365 / days / avg_os.where(avg_os > 0),
            "CIR": sums["Beban non-bunga"] / nii.where(nii > 0),
            "BOPO": sums["Beban operasional"] / sums["Pendapatan operasional"],
        }
    )


def bank_cost_of_fund(data: EdaData) -> pd.Series:
    """Bank-wide trailing 30-day cost of fund from daily interest expense (no January restart, unlike YTD)."""
    expense = data.finance_daily("Beban bunga").sum(axis=1).to_frame("cof")
    balance = data.dpk().sum(axis=1).to_frame("cof")
    return annualised(expense, balance)["cof"]


def deposito_share(data: EdaData) -> pd.Series:
    """Bank-wide share of deposito (retail + corporate) in total DPK."""
    deposito = data.dpk("Deposito Retail").sum(axis=1) + data.dpk("Deposito Korporasi").sum(axis=1)
    return deposito / data.dpk().sum(axis=1)


# ---- calendar ---------------------------------------------------------------------------------------------
def daily_changes(frame: pd.DataFrame) -> pd.DataFrame:
    """Log change on every calendar day (closed days included, to show what happens on them)."""
    return np.log(frame.where(frame > 0)).diff()


def calendar_effects(data: EdaData, frame: pd.DataFrame) -> dict[str, pd.Series]:
    """Mean of the cross-office median daily change by day of month, weekday, business day and Lebaran offset."""
    changes = daily_changes(frame).median(axis=1)
    calendar = calendar_frame(data.calendar)
    weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    return {
        "tanggal": changes.groupby(calendar["tanggal"]).mean(),
        "hari": changes.groupby(calendar["hari"]).mean().reindex(weekdays),
        "hari_kerja": changes.groupby(calendar["hari_kerja"]).mean(),
        "lebaran": changes.groupby(calendar["offset_lebaran"]).mean().loc[-21:21],
        "tutup_bulan": changes.groupby(calendar["tutup_bulan"]).mean(),
        "tutup_kuartal": changes.groupby(calendar["tutup_kuartal"]).mean(),
        "harian": changes,
    }


def closed_day_activity(data: EdaData, frames: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Typical absolute daily change on business vs closed days, and the closed/business ratio."""
    rows = {}
    for name, frame in frames.items():
        activity = daily_changes(frame).abs().median(axis=1).groupby(data.business).mean()
        rows[name] = {"hari kerja": activity.get(True), "hari libur": activity.get(False)}
    table = pd.DataFrame(rows).T
    table["libur / kerja"] = table["hari libur"] / table["hari kerja"]
    return table


# ---- credit quality dynamics ---------------------------------------------------------------------------------
def half_rise_day(ratio: pd.Series, smooth: int = 20, edge: int = 20):
    """First day a smoothed ratio covers half of its rise from the start level to the end level."""
    s = ratio.dropna().rolling(smooth, min_periods=min(5, smooth)).mean().dropna()
    low, high = s.iloc[:edge].mean(), s.iloc[-edge:].mean()
    if high - low <= 0:
        return pd.NaT
    return s.index[(s >= low + 0.5 * (high - low)).to_numpy().argmax()]


def kol2_npl_lag(data: EdaData, scenario: str = "kredit_memburuk") -> pd.DataFrame:
    """Per office in a deteriorating scenario: day Kol-2 and NPL reach half of their rise, and the lag."""
    offices = data.profile.index[data.profile["SKENARIO"] == scenario]
    kol2, npl = data.loan_quality("kol2"), data.loan_quality("npl")
    rows = []
    for office in offices:
        a, b = half_rise_day(kol2[office]), half_rise_day(npl[office])
        if pd.notna(a) and pd.notna(b):
            rows.append({"Kode uker": office, "kol2_half": a, "npl_half": b, "lag_hari": (b - a).days})
    return pd.DataFrame(rows).set_index("Kode uker")


# ---- stationarity -------------------------------------------------------------------------------------------
def stationarity_share(series: dict[str, pd.DataFrame], min_obs: int = 300) -> pd.DataFrame:
    """Share of offices where ADF rejects a unit root at 5%, per named frame."""
    rows = []
    for name, frame in series.items():
        pvalues = [
            adfuller(frame[c].dropna(), autolag="AIC")[1]
            for c in frame.columns
            if frame[c].count() >= min_obs and frame[c].std() > 0
        ]
        rows.append({"seri": name, "jumlah kantor": len(pvalues), "stasioner (ADF 5%)": float(np.mean(np.array(pvalues) < 0.05))})
    return pd.DataFrame(rows).set_index("seri")


# ---- scenario fingerprint ---------------------------------------------------------------------------------
FINGERPRINT_METRICS = {
    "Pertumbuhan DPK": "higher",
    "Pertumbuhan kredit": "higher",
    "CASA": "higher",
    "Kol-2": "lower",
    "NPL": "lower",
    "COF": "lower",
    "COC": "lower",
    "CIR": "lower",
    "BOPO": "lower",
    "Volatilitas DPK": "lower",
}


def office_metrics(data: EdaData) -> pd.DataFrame:
    """One row per office (Regional Offices excluded) with the end-of-period metrics used to compare scenarios."""
    offices = data.offices(exclude_ro=True)
    dpk = data.dpk()[offices]
    returns = st.log_returns(dpk, data.business)
    # Growth only for offices open on the first day: a new office's ramp-up is not comparable growth.
    from_start = data.profile.loc[offices, "TANGGAL_BUKA"] <= data.dates[0]
    metrics = pd.DataFrame(
        {
            "Pertumbuhan DPK": st.growth(dpk).where(from_start),
            "Pertumbuhan kredit": st.growth(data.loan()[offices]).where(from_start),
            "CASA": st.latest(data.frame(CASA_TOTAL)[offices] / dpk),
            "Kol-2": st.latest(data.loan_quality("kol2")[offices]),
            "NPL": st.latest(data.loan_quality("npl")[offices]),
            "COF": st.latest(data.ratio("COF (%)")[offices]),
            "COC": st.latest(data.ratio("COC (%)")[offices]),
            "CIR": st.latest(data.ratio("CIR (%)")[offices]),
            "BOPO": st.latest(data.ratio("BOPO (%)")[offices]),
            "Volatilitas DPK": returns.std() * np.sqrt(cfg.BUSINESS_DAYS_PER_YEAR),
        }
    )
    metrics["SKENARIO"] = data.profile.loc[offices, "SKENARIO"]
    metrics["TIPE KANTOR"] = data.profile.loc[offices, "TIPE KANTOR"]
    return metrics


def scenario_fingerprint(metrics: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Median metric per scenario and its signed z-score vs all offices (positive = better than typical)."""
    medians = metrics.groupby("SKENARIO")[list(FINGERPRINT_METRICS)].median()
    spread = metrics[list(FINGERPRINT_METRICS)].std()
    centre = metrics[list(FINGERPRINT_METRICS)].median()
    sign = pd.Series({k: 1 if v == "higher" else -1 for k, v in FINGERPRINT_METRICS.items()})
    score = (medians - centre) / spread * sign
    return medians, score


__all__ = [
    "FINGERPRINT_METRICS",
    "aggregated_ratios",
    "bank_cost_of_fund",
    "calendar_effects",
    "closed_day_activity",
    "deposito_share",
    "daily_changes",
    "dpk_composition",
    "half_rise_day",
    "income_statement",
    "integrity_checks",
    "kol2_npl_lag",
    "loan_composition",
    "office_metrics",
    "ratio_missing",
    "scenario_fingerprint",
    "segment_quality",
    "stationarity_share",
]
