"""Clustering parameters and the catalogue of anomaly metrics."""

from __future__ import annotations

from dataclasses import dataclass

MODEL_VERSION = "anomaly-kmeans-v2"
RANDOM_STATE = 42
N_INIT = 50

# Feature windows, in calendar days, always cut by date (never by row position).
# "Kondisi terkini" = the last RECENT_DAYS: ratios are computed once over this window from summed components.
RECENT_DAYS = 90  # one quarter
# CKPN: provisions of the recent window against the CKPN_BASELINE_DAYS just before it (latest change only).
CKPN_BASELINE_DAYS = 180
# DPK / Kredit: mean balance of the last GROWTH_DAYS against a stable baseline: the mean balance of
# BASELINE_DAYS centred on the same days one YEAR_LAG earlier (same season, so no calendar or one-off base effect).
GROWTH_DAYS = 30
BASELINE_DAYS = 90
YEAR_LAG = 365

# Offices that never extend credit: lending metrics do not apply to them.
NON_LENDING_TYPES = ("KANTOR KAS",)

# Anomaly score = robust z (MAD) against all offices, adverse direction only, clipped.
MAD_TO_SIGMA = 1.4826
SCORE_CAP = 6.0
# Same levels as the EWS `history` rule: warning beyond 1σ, critical beyond 2σ.
ANOMALY_WARNING = 1.0
ANOMALY_CRITICAL = 2.0

# Without --k, k is chosen inside this range (at least a normal group plus several anomaly types, and no more
# groups than ~128 offices can support): the highest silhouette among the k whose clusters name every metric
# that is critical at MIN_ANOMALY_GROUP offices or more, so a common anomaly type is never folded into Normal.
# Silhouette alone is nearly flat over this range and would happily drop such a group.
K_RANGE = range(4, 11)
MIN_ANOMALY_GROUP = 5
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
    lending_only: bool = False  # not applicable (NaN, score 0) to offices that do not lend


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
LENDING_CODES = tuple(m.code for m in METRICS if m.lending_only)

# Optional ground-truth column of meta/uko_profile.csv (synthetic data only); real data has none.
SCENARIO_COLUMN = "SKENARIO"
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
