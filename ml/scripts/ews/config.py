"""EWS parameters and the catalogue of monitored metrics."""

from __future__ import annotations

from dataclasses import dataclass

ROLLING_WINDOW = 30
EWMA_LAMBDA = 0.94
TRAILING_DAYS = 30
PEAK_WINDOW = 60
PEAK_SMOOTHING_DAYS = 20
CEILING_DAYS = 10

BAND_WARNING = 2.0
BAND_CRITICAL = 3.0

GARCH_MIN_OBS = 250
GARCH_REGIME_QUANTILE = 0.95
GARCH_QUANTILE_MIN_OBS = 60

DRIFT_MERGE_GAP = 5

# Spec "4. EWS Calculations": a value is compared with the mean (μ) and standard deviation (σ) of its own
# last 12 months; warning beyond 1σ, critical beyond 2σ in the adverse direction.
HISTORY_DAYS = 365
HISTORY_MIN_OBS = 200
HISTORY_WARNING = 1.0
HISTORY_CRITICAL = 2.0

FORECAST_TREND_DAYS = 10
FORECAST_ALERT_PROBABILITY = 0.5

INFO, WARNING, CRITICAL = 1, 2, 3
SEVERITY_NAMES = {INFO: "info", WARNING: "warning", CRITICAL: "critical"}


@dataclass(frozen=True)
class Metric:
    code: str
    label: str
    higher_is_better: bool
    ceiling_warning: float | None = None
    ceiling_critical: float | None = None
    peak_drop_warning: float | None = None
    peak_drop_critical: float | None = None
    historical: bool = False


METRICS = (
    # Growth and risk metrics of the spec (historical=True); the rest are extra internal checks.
    Metric("dpk", "DPK IWS", True, peak_drop_warning=0.05, peak_drop_critical=0.10, historical=True),
    Metric("dpk_nws", "DPK NWS", True, peak_drop_warning=0.05, peak_drop_critical=0.10, historical=True),
    Metric("kredit", "Total OS", True, peak_drop_warning=0.05, peak_drop_critical=0.10, historical=True),
    Metric("npl", "NPL", False, ceiling_warning=0.035, ceiling_critical=0.05, historical=True),
    Metric("kol2", "KOL2", False, ceiling_warning=0.065, historical=True),
    Metric("cof", "CoF", False, ceiling_warning=0.035),
    Metric("coc", "CoC", False, ceiling_warning=0.035),
    Metric("cir", "CIR", False, ceiling_warning=0.55),
    Metric("ckpn", "CKPN", False),
)
