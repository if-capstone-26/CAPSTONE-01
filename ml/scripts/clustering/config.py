"""Clustering parameters and the catalogue of anomaly metrics."""

from __future__ import annotations

from dataclasses import dataclass

MODEL_VERSION = "anomaly-kmeans-v1"
RANDOM_STATE = 42
N_INIT = 50

# Feature windows, in business days.
RATIO_DAYS = 60  # mean of the trailing-30-day ratios over the last ~3 months
GROWTH_DAYS = 20  # balance averaged over ~1 month at both ends of the growth
CKPN_DAYS = 120  # provisions summed over ~6 months, compared with the same window a year earlier
YEAR_LAG = 250  # ~1 year of business days

# Anomaly score = robust z (MAD) against all offices, adverse direction only, clipped.
MAD_TO_SIGMA = 1.4826
SCORE_CAP = 6.0
# Same levels as the EWS `history` rule: warning beyond 1σ, critical beyond 2σ.
ANOMALY_WARNING = 1.0
ANOMALY_CRITICAL = 2.0

# k is chosen by silhouette inside this range: at least a normal group plus several anomaly types, and
# no more groups than ~128 offices can support.
K_RANGE = range(4, 11)
MAX_LABEL_METRICS = 3
NORMAL_LABEL = "Normal"

URGENCY_NAMES = ("info", "warning", "critical")


@dataclass(frozen=True)
class AnomalyMetric:
    code: str
    label: str
    group: str  # dpk / loan / ratio, as in the LLM input contract (#77)
    higher_is_better: bool
    anomaly_phrase: str
    lending_only: bool = False


METRICS = (
    AnomalyMetric("cir", "CIR", "ratio", False, "CIR tinggi"),
    AnomalyMetric("coc", "CoC", "ratio", False, "CoC tinggi", lending_only=True),
    AnomalyMetric("cof", "CoF", "ratio", False, "CoF tinggi"),
    AnomalyMetric("bopo", "BOPO", "ratio", False, "BOPO tinggi"),
    AnomalyMetric("ckpn", "CKPN", "loan", False, "CKPN naik", lending_only=True),
    AnomalyMetric("dpk", "DPK", "dpk", True, "DPK turun"),
    AnomalyMetric("kredit", "Kredit", "loan", True, "Kredit turun", lending_only=True),
)
METRIC_CODES = tuple(m.code for m in METRICS)
METRIC_BY_CODE = {m.code: m for m in METRICS}

# Scenario -> metrics it is expected to push out of line. Used only to evaluate (ground truth), never as input.
EXPECTED_ANOMALIES = {
    "sehat": (),
    "dana_mahal": ("cof",),
    "dpk_menurun": ("dpk",),
    "kredit_memburuk": ("coc", "ckpn", "bopo"),
    "tidak_efisien": ("cir", "bopo"),
    "tumbuh_agresif": ("coc", "ckpn"),
}


def urgency(score: float) -> str:
    """Maps an anomaly score to info / warning / critical."""
    if score >= ANOMALY_CRITICAL:
        return URGENCY_NAMES[2]
    if score >= ANOMALY_WARNING:
        return URGENCY_NAMES[1]
    return URGENCY_NAMES[0]
