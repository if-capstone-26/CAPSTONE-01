"""Forecast parameters and the catalogue of forecast series, keyed like the backend's trend series."""

from __future__ import annotations

from dataclasses import dataclass

QUANTILES = (0.1, 0.5, 0.9)
CONTEXT_DAYS = 512
BACKTEST_DAYS = 28
DIFF_WINDOW = 60
EWMA_TREND_SPAN = 10
EWMA_LAMBDA = 0.94
EWMA_MIN_OBS = 30

CHRONOS_MODEL = "amazon/chronos-bolt-small"
CHRONOS_BATCH_SIZE = 256

MODEL_NAMES = ("chronos", "ewma", "naive")


@dataclass(frozen=True)
class Series:
    id: str
    label: str
    file: str
    share_of: str | None = None


LOAN_TOTAL = "loan/loan_os_total_harian.csv"

SERIES = (
    Series("dpk", "DPK IWS", "dpk/dpk_dpk_iws_harian.csv"),
    Series("dpk-nws", "DPK NWS", "dpk/dpk_dpk_nws_harian.csv"),
    Series("tabungan", "Tabungan", "dpk/dpk_tabungan_harian.csv"),
    Series("giro-iws", "Giro IWS", "dpk/dpk_giro_iws_harian.csv"),
    Series("giro-nws", "Giro NWS", "dpk/dpk_giro_nws_harian.csv"),
    Series("deposito-iws", "Deposito IWS", "dpk/dpk_deposito_iws_harian.csv"),
    Series("deposito-nws", "Deposito NWS", "dpk/dpk_deposito_nws_harian.csv"),
    Series("casa-iws", "CASA IWS", "dpk/dpk_casa_iws_harian.csv"),
    Series("casa-nws", "CASA NWS", "dpk/dpk_casa_nws_harian.csv"),
    Series("kredit", "Total OS", LOAN_TOTAL),
    Series("os-mikro", "OS Mikro", "loan/loan_os_mikro_harian.csv"),
    Series("os-small", "OS Small", "loan/loan_os_small_harian.csv"),
    Series("os-medium", "OS Medium", "loan/loan_os_medium_harian.csv"),
    Series("os-konsumer", "OS Konsumer", "loan/loan_os_konsumer_harian.csv"),
    Series("kol2", "KOL2 (%)", "loan/loan_kol2_total_harian.csv", share_of=LOAN_TOTAL),
    Series("npl", "NPL (%)", "loan/loan_npl_total_harian.csv", share_of=LOAN_TOTAL),
    Series("ckpn", "CKPN", "finance/finance_beban_ckpn_harian.csv"),
)
