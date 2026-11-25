"""Builds the daily monitored series per UKO from the long daily CSVs in ml/data."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from datagen import config as cfg
from datagen.bank_calendar import build_calendar

from .config import TRAILING_DAYS

REGIONAL_OFFICE = "REGIONAL OFFICE"


def load_profile(data_dir: Path) -> pd.DataFrame:
    """Reads the office profile without Regional Offices, which are not UKO."""
    profile = pd.read_csv(data_dir / "meta" / "uko_profile.csv")
    return profile[profile["TIPE KANTOR"] != REGIONAL_OFFICE].set_index("Kode uker")


def load_daily(data_dir: Path, relative: str, offices: pd.Index) -> pd.DataFrame:
    """Reads a long daily CSV (one row per office and TANGGAL) as a frame of date rows by office columns."""
    table = pd.read_csv(data_dir / relative, usecols=["Kode uker", cfg.DATE_COL, cfg.VALUE_COL])
    frame = table.pivot(index=cfg.DATE_COL, columns="Kode uker", values=cfg.VALUE_COL).astype(float)
    frame = frame.reindex(pd.unique(table[cfg.DATE_COL]))
    frame.index = pd.to_datetime(frame.index)
    frame.index.name = None
    frame.columns.name = None
    return frame.reindex(columns=offices)


def daily_flow(ytd: pd.DataFrame) -> pd.DataFrame:
    """Turns a year-to-date accrual into daily amounts, keeping the 1 January restart."""
    flow = ytd.diff()
    first_of_year = (ytd.index.month == 1) & (ytd.index.day == 1)
    flow[first_of_year] = ytd[first_of_year]
    return flow


def trailing_sum(flow: pd.DataFrame) -> pd.DataFrame:
    """Sums a daily flow over the trailing window."""
    return flow.rolling(TRAILING_DAYS, min_periods=TRAILING_DAYS).sum()


def trailing_mean(balance: pd.DataFrame) -> pd.DataFrame:
    """Averages a balance over the trailing window."""
    return balance.rolling(TRAILING_DAYS, min_periods=TRAILING_DAYS).mean()


def annualised(flow: pd.DataFrame, balance: pd.DataFrame) -> pd.DataFrame:
    """Annualises a trailing flow against the average balance."""
    return trailing_sum(flow) * 365 / TRAILING_DAYS / trailing_mean(balance)


def business_days_only(frame: pd.DataFrame) -> pd.DataFrame:
    """Drops closed days, whose flat balances would understate volatility."""
    calendar = build_calendar(str(frame.index[0].date()), str(frame.index[-1].date()))
    return frame[calendar.business]


def build_series(data_dir: Path, offices: pd.Index) -> dict[str, pd.DataFrame]:
    """Returns one business-day frame per metric code, with non-positive values as NaN."""

    def load(relative: str) -> pd.DataFrame:
        return load_daily(data_dir, relative, offices)

    dpk = load("dpk/dpk_dpk_iws_harian.csv")
    dpk_nws = load("dpk/dpk_dpk_nws_harian.csv")
    loans = load("loan/loan_os_total_harian.csv")
    npl = load("loan/loan_npl_total_harian.csv")
    kol2 = load("loan/loan_kol2_total_harian.csv")
    interest = daily_flow(load("finance/finance_beban_bunga_harian.csv"))
    provisions = daily_flow(load("finance/finance_beban_ckpn_harian.csv"))
    non_interest = daily_flow(load("finance/finance_beban_nonbunga_harian.csv"))
    income = daily_flow(load("finance/finance_pendapatan_bunga_harian.csv"))

    positive_loans = loans.where(loans > 0)
    net_interest = trailing_sum(income) - trailing_sum(interest)
    series = {
        "dpk": dpk,
        "dpk_nws": dpk_nws,
        "kredit": loans,
        "npl": npl / positive_loans,
        "kol2": kol2 / positive_loans,
        "cof": annualised(interest, dpk),
        "coc": annualised(provisions, positive_loans),
        "cir": trailing_sum(non_interest) / net_interest.where(net_interest > 0),
        "ckpn": trailing_sum(provisions).where(positive_loans.notna()),
    }
    cleaned = {}
    for code, frame in series.items():
        finite = frame.replace([np.inf, -np.inf], np.nan)
        cleaned[code] = business_days_only(finite.where(finite > 0))
    return cleaned
