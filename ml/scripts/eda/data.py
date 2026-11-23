"""Loads the published CSVs as tidy, analysis-ready frames.

Every daily table (long and key-only: Kode uker + TANGGAL + NILAI, one row per office and day) becomes a frame
with dates as rows and `Kode uker` as columns. Office metadata comes from the profile table. Balances are 0 before an office opens; `EdaData` turns those days into NaN so they
do not distort statistics, the same convention the ratio table already uses.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from datagen import config as cfg
from datagen import read_datasets
from datagen.bank_calendar import BankCalendar, build_calendar
from ews.series import daily_flow

ML_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ML_ROOT / "data"

PROFILE_TABLE = "meta/uko_profile.csv"
RATIO_TABLE = "ratio/rasio_keuangan_harian.csv"
RATES_TABLE = "rates/suku_bunga_harian.csv"

# Leaf deposit products: they add up to total DPK (`dpk_dpk_iws`).
DPK_PRODUCTS = {
    "Tabungan": "dpk/dpk_tabungan_harian.csv",
    "Giro Retail": "dpk/dpk_giro_nws_harian.csv",
    "Giro Korporasi": "dpk/dpk_giro_corp_harian.csv",
    "Deposito Retail": "dpk/dpk_deposito_nws_harian.csv",
    "Deposito Korporasi": "dpk/dpk_deposito_corp_harian.csv",
}
DPK_TOTAL = "dpk/dpk_dpk_iws_harian.csv"
CASA_TOTAL = "dpk/dpk_casa_iws_harian.csv"

LOAN_SEGMENTS = ["mikro", "small", "konsumer", "medium"]
LOAN_KINDS = ("os", "kol2", "npl")

# Year-to-date P&L components (reset every 1 January).
FINANCE_ITEMS = {
    "Pendapatan bunga": "finance/finance_pendapatan_bunga_harian.csv",
    "Fee based income": "finance/finance_fee_based_income_harian.csv",
    "Beban bunga": "finance/finance_beban_bunga_harian.csv",
    "Beban non-bunga": "finance/finance_beban_nonbunga_harian.csv",
    "Beban CKPN": "finance/finance_beban_ckpn_harian.csv",
    "Pendapatan operasional": "finance/finance_pendapatan_operasional_harian.csv",
    "Beban operasional": "finance/finance_beban_operasional_harian.csv",
}
RATIO_INDICATORS = ["COF (%)", "COC (%)", "CIR (%)", "BOPO (%)"]

TABLE_GROUPS = {
    "dpk": "Saldo akhir hari DPK",
    "loan": "Saldo kredit (OS, Kol-2, NPL)",
    "finance": "Komponen laba-rugi year-to-date",
    "ratio": "Rasio keuangan YTD",
    "rates": "Suku bunga (seluruh bank)",
    "meta": "Profil & skenario UKO",
}


def loan_table(kind: str, segment: str = "total") -> str:
    """Relative path of a loan table, e.g. loan_table("npl", "mikro")."""
    if kind not in LOAN_KINDS:
        raise ValueError(f"kind must be one of {LOAN_KINDS}")
    return f"loan/loan_{kind}_{segment}_harian.csv"


def table_days(table: pd.DataFrame) -> list[str]:
    """Days (YYYY-MM-DD) a long table covers, in file order; empty for tables without dates."""
    if cfg.DATE_COL not in table.columns:
        return []
    return list(pd.unique(table[cfg.DATE_COL]))


def long_to_frame(table: pd.DataFrame, key: str = "Kode uker") -> pd.DataFrame:
    """Long table -> frame with dates as rows and `key` values as columns (float), columns in file order."""
    frame = table.pivot(index=cfg.DATE_COL, columns=key, values=cfg.VALUE_COL).astype(float)
    frame = frame.reindex(index=table_days(table), columns=pd.unique(table[key]))
    frame.index = pd.to_datetime(frame.index)
    frame.index.name = "tanggal"
    frame.columns.name = key
    return frame


@dataclass
class EdaData:
    """All published tables plus convenience accessors keyed by office (`Kode uker`)."""

    tables: dict[str, pd.DataFrame]
    calendar: BankCalendar
    _cache: dict[str, pd.DataFrame] = field(default_factory=dict, repr=False)

    # ---- metadata -----------------------------------------------------------------------------------------
    @property
    def profile(self) -> pd.DataFrame:
        """Office profile (hierarchy columns, scenario, opening date), indexed by Kode uker."""
        if "profile" not in self._cache:
            profile = self.tables[PROFILE_TABLE].set_index("Kode uker")
            profile["TANGGAL_BUKA"] = pd.to_datetime(profile["TANGGAL_BUKA"])
            self._cache["profile"] = profile
        return self._cache["profile"]

    @property
    def dates(self) -> pd.DatetimeIndex:
        return self.calendar.dates

    @property
    def business(self) -> pd.Series:
        """True on bank business days."""
        return pd.Series(self.calendar.business, index=self.dates, name="hari_kerja")

    def offices(self, exclude_ro: bool = False) -> pd.Index:
        profile = self.profile
        if exclude_ro:
            profile = profile[profile["TIPE KANTOR"] != cfg.REGIONAL_OFFICE]
        return profile.index

    def opened(self) -> pd.DataFrame:
        """Boolean frame (dates x offices): True once the office is open."""
        open_day = self.profile["TANGGAL_BUKA"]
        return pd.DataFrame(
            self.dates.to_numpy()[:, None] >= open_day.to_numpy()[None, :], index=self.dates, columns=open_day.index
        )

    # ---- series -------------------------------------------------------------------------------------------
    def frame(self, relative: str, mask_closed: bool = True) -> pd.DataFrame:
        """Dates x offices frame of a daily table. With mask_closed, days before opening become NaN."""
        cache_key = f"{relative}|{mask_closed}"
        if cache_key not in self._cache:
            frame = long_to_frame(self.tables[relative])
            if mask_closed:
                frame = frame.where(self.opened().reindex(columns=frame.columns))
            self._cache[cache_key] = frame
        return self._cache[cache_key]

    def dpk(self, product: str | None = None) -> pd.DataFrame:
        """Total DPK, or one leaf product (a key of DPK_PRODUCTS)."""
        return self.frame(DPK_TOTAL if product is None else DPK_PRODUCTS[product])

    def loan(self, kind: str = "os", segment: str = "total") -> pd.DataFrame:
        return self.frame(loan_table(kind, segment))

    def loan_quality(self, kind: str = "npl", segment: str = "total") -> pd.DataFrame:
        """Kol-2 or NPL as a share of OS; NaN where the office has no outstanding in that segment."""
        outstanding = self.loan("os", segment)
        return self.loan(kind, segment) / outstanding.where(outstanding > 0)

    def ratio(self, indicator: str) -> pd.DataFrame:
        """One YTD ratio (COF/COC/CIR/BOPO). Inapplicable values are already NaN in the CSV."""
        table = self.tables[RATIO_TABLE]
        return long_to_frame(table[table["INDIKATOR_RASIO"] == indicator])

    def finance_ytd(self, item: str) -> pd.DataFrame:
        return self.frame(FINANCE_ITEMS[item])

    def finance_daily(self, item: str) -> pd.DataFrame:
        """Daily amount of a YTD P&L item (difference of the YTD sum, restarting each 1 January)."""
        return daily_flow(self.finance_ytd(item))

    def rates(self) -> pd.DataFrame:
        """Dates x rate indicator, as decimal fractions (0.0575 = 5.75%)."""
        return long_to_frame(self.tables[RATES_TABLE], key="INDIKATOR")


def load_data(data_dir: Path = DATA_DIR) -> EdaData:
    """Reads every CSV under data_dir (missing values only from the literal `NaN`)."""
    tables = read_datasets(Path(data_dir))
    days = table_days(tables[DPK_TOTAL])
    return EdaData(tables=tables, calendar=build_calendar(days[0], days[-1]))


def catalogue(tables: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """One row per CSV: group, rows, metadata columns, first/last day and missing cells."""
    rows = []
    for path, table in tables.items():
        days = table_days(table)
        values = table[cfg.VALUE_COL] if days else table
        meta = [c for c in table.columns if c not in (cfg.DATE_COL, cfg.VALUE_COL)]
        rows.append(
            {
                "file": path,
                "kelompok": TABLE_GROUPS.get(path.split("/")[0], path.split("/")[0]),
                "baris": len(table),
                "kolom_meta": len(meta),
                "hari": len(days),
                "mulai": days[0] if days else "-",
                "akhir": days[-1] if days else "-",
                "sel_kosong": int(values.isna().to_numpy().sum()),
            }
        )
    return pd.DataFrame(rows)


def calendar_frame(calendar: BankCalendar) -> pd.DataFrame:
    """Calendar flags per day, handy for grouping (business day, payroll, period close, Lebaran)."""
    dates = calendar.dates
    return pd.DataFrame(
        {
            "hari_kerja": calendar.business,
            "hari": dates.day_name(),
            "tanggal": dates.day,
            "bulan": dates.month,
            "tahun": dates.year,
            "payroll": calendar.payroll,
            "awal_bulan": calendar.early_month,
            "tutup_bulan": calendar.month_close,
            "tutup_kuartal": calendar.quarter_close,
            "tutup_tahun": calendar.year_close,
            "offset_lebaran": calendar.lebaran_offset,
        },
        index=dates,
    )


def scenario_of(data: EdaData) -> pd.Series:
    return data.profile["SKENARIO"]


def aggregate(frame: pd.DataFrame, by: pd.Series) -> pd.DataFrame:
    """Sums office columns per group (e.g. region), skipping NaN; all-NaN groups stay NaN."""
    grouped = frame.T.groupby(by.reindex(frame.columns)).sum(min_count=1).T
    grouped.columns.name = by.name
    return grouped


def share(part: pd.DataFrame, whole: pd.DataFrame) -> pd.DataFrame:
    return part / whole.where(whole > 0)


__all__ = [
    "DATA_DIR",
    "DPK_PRODUCTS",
    "DPK_TOTAL",
    "CASA_TOTAL",
    "LOAN_SEGMENTS",
    "FINANCE_ITEMS",
    "RATIO_INDICATORS",
    "EdaData",
    "aggregate",
    "calendar_frame",
    "catalogue",
    "load_data",
    "loan_table",
    "scenario_of",
    "share",
    "long_to_frame",
]
