"""Input builder: one JSON object per UKO with metrics, MoM / YTD changes, cluster statistics and EWS alerts.

Besides the fields of the #77 input contract, each metric carries what the code decides (urgency, trend and
their basis) and display strings for every number, so the LLM interprets and never computes or formats.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from clustering.config import CKPN_BASELINE_DAYS, RECENT_DAYS
from clustering.features import build_features, lending_offices
from clustering.model import ClusterModel

from .config import (
    ACTIONS,
    ALERT_RECENT_DAYS,
    MANIFEST_PATH,
    MAX_CANDIDATES,
    METRIC_BY_EWS_CODE,
    METRICS,
    SCORE_CRITICAL,
    SCORE_WARNING,
    STABLE_AMOUNT_CHANGE,
    PLAYBOOK_PATH,
    STABLE_RATIO_CHANGE,
    LlmMetric,
    max_urgency,
)
from .formatting import change_text, decimal, numbers_in, relative, value_text
from .metrics import metric_table
from .playbook import Action, load_playbook, rank

INFINITE_TEXT = "tidak terdefinisi (penyebut ≤ 0)"
NO_LIMIT = "tidak ada"


@dataclass
class Context:
    """Everything computed once per run and shared by every UKO."""

    as_of: pd.Timestamp
    profile: pd.DataFrame
    table: dict[str, pd.DataFrame]
    model: ClusterModel
    cluster_id: pd.Series
    features: pd.DataFrame  # clustering feature values behind the anomaly scores
    scores: pd.DataFrame
    lends: pd.Series
    alerts: pd.DataFrame
    playbook: tuple[Action, ...]


def load_alerts(path: Path | None) -> list[dict]:
    """EWS alerts as written by `run_ews.py --output` (empty without a file)."""
    if path is None:
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def recent_alerts(alerts: list[dict], as_of: pd.Timestamp) -> pd.DataFrame:
    """Alerts on metrics of the LLM catalogue that were detected by `as_of` and still active on it, or last seen
    within ALERT_RECENT_DAYS before it. The alerts may come from a later EWS run (e.g. for an earlier position
    date of the fine-tuning dataset): an alert seen after `as_of` was ongoing on it, so it counts as active."""
    columns = ["ukoCode", "metric", "rule", "severity", "detectedOn", "lastSeenOn", "isActive", "title"]
    frame = pd.DataFrame(alerts, columns=columns)
    if frame.empty:
        return frame
    since = as_of - pd.Timedelta(days=ALERT_RECENT_DAYS)
    detected, seen = pd.to_datetime(frame["detectedOn"]), pd.to_datetime(frame["lastSeenOn"])
    keep = (detected <= as_of) & (seen >= since) & frame["metric"].isin(METRIC_BY_EWS_CODE)
    frame = frame[keep].copy()
    frame["isActive"] = frame["isActive"].astype(bool) | (seen[keep] > as_of)
    frame["key"] = frame["metric"].map(lambda code: METRIC_BY_EWS_CODE[code].key)
    return frame


def build_context(
    profile: pd.DataFrame,
    series: dict[str, pd.DataFrame],
    model: ClusterModel,
    as_of: pd.Timestamp,
    alerts: list[dict],
    playbook: tuple[Action, ...] | None = None,
) -> Context:
    """Shared state of one run; `playbook` defaults to ml/playbook/actions.yaml."""
    features = build_features(profile, series, as_of)
    return Context(
        as_of=as_of,
        profile=profile,
        table=metric_table(series, as_of),
        model=model,
        cluster_id=model.predict(features),
        features=features,
        scores=model.scores(features),
        lends=lending_offices(profile, series, as_of),
        alerts=recent_alerts(alerts, as_of),
        playbook=load_playbook(PLAYBOOK_PATH, MANIFEST_PATH) if playbook is None else playbook,
    )


def finite(value) -> float | None:
    return float(value) if value is not None and math.isfinite(value) else None


def trend(metric: LlmMetric, mom: float | None) -> str:
    """improving / stable / worsening from the month-on-month change and the metric's good direction."""
    tolerance = STABLE_RATIO_CHANGE if metric.unit == "ratio" else STABLE_AMOUNT_CHANGE
    if mom is None or abs(mom) < tolerance:
        return "stable"
    return "improving" if (mom > 0) == metric.higher_is_better else "worsening"


def feature_text(code: str, feature: float) -> str:
    """What the clustering measured for this metric (its windows differ from the 30-day values)."""
    if code in ("dpk", "kredit"):
        if math.isinf(feature):
            return "saldo turun ke 0 dari setahun lalu"
        return f"pertumbuhan tahunan (YoY, bukan YTD) {relative(math.exp(feature) - 1)}"
    if code == "ckpn":
        if math.isinf(feature):
            return f"beban CKPN muncul setelah {CKPN_BASELINE_DAYS} hari tanpa beban"
        return f"laju CKPN {RECENT_DAYS} hari terakhir {relative(math.exp(feature) - 1)} vs {CKPN_BASELINE_DAYS} hari sebelumnya"
    if math.isinf(feature):
        return f"penyebut ≤ 0 dalam {RECENT_DAYS} hari terakhir"
    return f"{value_text(feature, 'ratio')} dalam {RECENT_DAYS} hari terakhir"


def urgency_basis(
    metric: LlmMetric, value: float, score: float | None, feature: float | None, alerts: pd.DataFrame
) -> list[tuple[str, str]]:
    """(urgency, reason) pairs behind a metric's urgency: anomaly score, EWS ceiling, EWS alerts."""
    basis = []
    if score is not None and score >= SCORE_WARNING:
        level = "critical" if score >= SCORE_CRITICAL else "warning"
        measured = f"{feature_text(metric.cluster_code, feature)}, " if feature is not None and not math.isnan(feature) else ""
        basis.append((level, f"{measured}skor anomali {decimal(score)}σ terhadap median semua UKO"))
    if not metric.higher_is_better and math.isinf(value):
        basis.append(("critical", "penyebut ≤ 0"))
    elif metric.ceiling_critical is not None and value >= metric.ceiling_critical:
        basis.append(("critical", f"di atas batas {value_text(metric.ceiling_critical, 'ratio')}"))
    elif metric.ceiling_warning is not None and value >= metric.ceiling_warning:
        basis.append(("warning", f"di atas batas {value_text(metric.ceiling_warning, 'ratio')}"))
    for alert in alerts.itertuples():
        basis.append((alert.severity, f"alert EWS {alert.rule} ({alert.severity}) sejak {alert.detectedOn}"))
    return basis


def cluster_stats(ctx: Context, metric: LlmMetric, office: int) -> tuple[float | None, int | None]:
    """Median of the cluster members and the office's rank among them (1 = worst)."""
    members = ctx.cluster_id[ctx.cluster_id == ctx.cluster_id[office]].index
    values = ctx.table["value"].loc[members, metric.key]
    values = values.dropna()
    if office not in values.index:
        return None, None
    finite_values = values[np.isfinite(values)]
    median = finite(finite_values.median()) if len(finite_values) else None
    worst_first = values.rank(ascending=metric.higher_is_better, method="min")
    return median, int(worst_first[office])


def median_position(value_display: str, median_display: str | None, value: float, median: float | None) -> str | None:
    """above / below / equal: the office's value against the cluster median (equal when they display alike)."""
    if median is None:
        return None
    if value_display == median_display:
        return "equal"
    return "above" if value > median else "below"


def limit_text(metric: LlmMetric) -> str:
    """The metric's EWS ceilings, e.g. "3,5% (warning), 5,0% (critical)", or "tidak ada"."""
    limits = ((metric.ceiling_warning, "warning"), (metric.ceiling_critical, "critical"))
    return ", ".join(f"{value_text(v, 'ratio')} ({level})" for v, level in limits if v is not None) or NO_LIMIT


POSITION_TEXT = {"above": "di atas median klaster", "below": "di bawah median klaster", "equal": "sama dengan median klaster"}


def position_text(metric: LlmMetric, position: str | None) -> str | None:
    """E.g. "di atas median klaster (lebih buruk)", decided by code so the model never compares numbers."""
    if position is None:
        return None
    if position == "equal":
        return POSITION_TEXT[position]
    better = (position == "above") == metric.higher_is_better
    return f"{POSITION_TEXT[position]} ({'lebih baik' if better else 'lebih buruk'})"


def metric_entry(ctx: Context, metric: LlmMetric, office: int) -> dict | None:
    """One metric of one UKO; None when it does not apply (no lending) or has no value yet (new office)."""
    if metric.lending_only and not ctx.lends[office]:
        return None
    raw = float(ctx.table["value"].loc[office, metric.key])
    if math.isnan(raw):
        return None
    mom = finite(ctx.table["mom_change"].loc[office, metric.key])
    ytd = finite(ctx.table["ytd_change"].loc[office, metric.key])
    median, rank = cluster_stats(ctx, metric, office)
    score = finite(ctx.scores.loc[office, metric.cluster_code]) if metric.cluster_code else None
    feature = float(ctx.features.loc[office, metric.cluster_code]) if metric.cluster_code else None
    alerts = ctx.alerts[(ctx.alerts["ukoCode"] == str(office)) & (ctx.alerts["key"] == metric.key)] \
        if not ctx.alerts.empty else ctx.alerts
    basis = urgency_basis(metric, raw, score, feature, alerts)
    shown = value_text(raw, metric.unit) or INFINITE_TEXT
    position = median_position(shown, value_text(median, metric.unit), raw, median)
    return {
        "key": metric.key,
        "label": metric.label,
        "group": metric.group,
        "direction": metric.direction,
        "unit": metric.unit,
        "value": finite(raw),
        "mom_change": mom,
        "ytd_change": ytd,
        "cluster_median": median,
        "cluster_rank": rank,
        "median_position": position,
        "urgency": max_urgency(level for level, _ in basis),
        "trend": trend(metric, mom),
        "urgency_basis": [reason for _, reason in basis],
        "display": {
            "value": shown,
            "median_position": position_text(metric, position),
            "mom_change": change_text(mom, metric.unit),
            "ytd_change": change_text(ytd, metric.unit),
            "cluster_median": value_text(median, metric.unit),
            "ews_limit": limit_text(metric),
        },
    }


def candidate_actions(ctx: Context, office_type: str, metrics: list[dict]) -> list[dict]:
    """The playbook actions that fit this UKO, most relevant first, at most MAX_CANDIDATES."""
    by_key = {m["key"]: m for m in metrics}
    return [
        {"id": a.id, "action": a.action, "type": a.type, "related_metrics": a.related(by_key)}
        for a in rank(ctx.playbook, office_type, metrics)[:MAX_CANDIDATES]
    ]


def build_input(ctx: Context, office: int) -> dict:
    """The LLM input for one UKO."""
    row = ctx.profile.loc[office]
    cluster = next(c for c in ctx.model.clusters if c.id == int(ctx.cluster_id[office]))
    metrics = [entry for m in METRICS if (entry := metric_entry(ctx, m, office)) is not None]
    office_type = str(row["TIPE KANTOR"])
    alerts = ctx.alerts[ctx.alerts["ukoCode"] == str(office)] if not ctx.alerts.empty else ctx.alerts
    return {
        "uko": {
            "code": str(office),
            "name": str(row["NAMA_UKER"]),
            "type": office_type,
            "area": str(row["NAMA AREA"]),
        },
        "as_of": str(ctx.as_of.date()),
        "cluster": {
            "id": cluster.id,
            "label": cluster.label,
            "size": cluster.size,
            "urgency": cluster.urgency,
        },
        "overall_urgency": max_urgency(m["urgency"] for m in metrics),
        "metrics": metrics,
        "ews_alerts": [
            {
                "metric": alert.key,
                "rule": alert.rule,
                "severity": alert.severity,
                "detected_on": alert.detectedOn,
                "is_active": bool(alert.isActive),
                "title": alert.title,
            }
            for alert in alerts.itertuples()
        ],
        "actions": candidate_actions(ctx, office_type, metrics),
    }


def llm_view(payload: dict) -> dict:
    """What the LLM sees: the input with display strings in place of raw numbers."""
    return {
        "uko": payload["uko"],
        "as_of": payload["as_of"],
        "cluster": payload["cluster"],
        "overall_urgency": payload["overall_urgency"],
        "metrics": [
            {
                "key": m["key"],
                "label": m["label"],
                "group": m["group"],
                "direction": m["direction"],
                "urgency": m["urgency"],
                "trend": m["trend"],
                "urgency_basis": m["urgency_basis"],
                "nilai": m["display"]["value"],
                "perubahan_mom": m["display"]["mom_change"],
                "perubahan_ytd": m["display"]["ytd_change"],
                "median_klaster": m["display"]["cluster_median"],
                "dibanding_median": m["display"]["median_position"],
                "peringkat_terburuk_di_klaster": m["cluster_rank"],
                "batas_ews": m["display"]["ews_limit"],
                "contoh_tindakan": ACTIONS[m["key"]],
            }
            for m in payload["metrics"]
        ],
        "ews_alerts": payload["ews_alerts"],
        "kandidat_tindakan": [
            {"tindakan": a["action"], "metrik": a["related_metrics"]} for a in payload.get("actions", [])
        ],
    }


def quotable_numbers(payload: dict) -> set[str]:
    """Numbers the LLM may write: those of the LLM view (display strings, ranks, sizes, dates) and 1–10."""
    view = llm_view(payload)
    dates = [view["as_of"], *(alert["detected_on"] for alert in view["ews_alerts"])]
    date_parts = {str(int(part)) for date in dates for part in date.split("-")}
    return numbers_in(json.dumps(view, ensure_ascii=False)) | date_parts | {str(n) for n in range(1, 11)}
