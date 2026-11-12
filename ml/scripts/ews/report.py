"""Writes the evaluation report comparing alerts with the scenario labels."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .config import FORECAST_ALERT_PROBABILITY, METRICS, WARNING
from .rules import Episode


def markdown_table(frame: pd.DataFrame) -> str:
    """Renders a frame as a Markdown table."""
    header = "| " + " | ".join(str(column) for column in frame.columns) + " |"
    rule = "| " + " | ".join("---" for _ in frame.columns) + " |"
    rows = ["| " + " | ".join(str(value) for value in row) + " |" for row in frame.to_numpy()]
    return "\n".join([header, rule, *rows])


def share_of_days(
    episodes: pd.DataFrame,
    profile: pd.DataFrame,
    series: dict[str, pd.DataFrame],
    rule: str,
) -> pd.DataFrame:
    """Average % of calendar days under an actionable alert, per scenario and metric."""
    actionable = episodes[(episodes["rule"] == rule) & (episodes["level"] >= WARNING)]
    days = (actionable["end"] - actionable["start"]).dt.days + 1
    rows = {}
    for metric in METRICS:
        levels = series[metric.code]
        offices = levels.columns[levels.notna().any()]
        period_days = (levels.index[-1] - levels.index[0]).days + 1
        chosen = actionable["metric"] == metric.code
        per_office = days[chosen].groupby(actionable.loc[chosen, "office"]).sum()
        share = per_office.reindex(offices).fillna(0) / period_days * 100
        rows[metric.label] = share.groupby(profile["SKENARIO"].reindex(offices)).mean().round(1)
    return pd.DataFrame(rows).rename_axis("Skenario").reset_index()


def active_counts(episodes: pd.DataFrame, as_of: pd.Timestamp) -> pd.DataFrame:
    """Counts alerts still true on the run date per metric and rule."""
    today = episodes[episodes["end"] == as_of]
    table = today.groupby(["metric", "rule"]).size().rename("Alert aktif").reset_index()
    return table.rename(columns={"metric": "Metrik", "rule": "Aturan"})


def backtest_table(scores: dict[str, dict]) -> pd.DataFrame:
    """Lays out the next-day forecast backtest per metric."""
    rows = [
        {
            "Metrik": label,
            "Peringatan": score["warnings"],
            "Terbukti": score["hits"],
            "Presisi %": round(score["precision"] * 100, 1),
            "Recall %": round(score["recall"] * 100, 1),
            "Base rate %": round(score["base_rate"] * 100, 2),
        }
        for label, score in scores.items()
    ]
    return pd.DataFrame(rows)


def write_report(
    path: Path,
    episodes: list[Episode],
    profile: pd.DataFrame,
    series: dict[str, pd.DataFrame],
    stats: dict,
    as_of: pd.Timestamp,
) -> None:
    """Writes ml/reports/ews_evaluation.md from one run."""
    frame = pd.DataFrame([vars(episode) for episode in episodes])
    per_office = len(frame) / len(profile)
    lines = [
        "# EWS evaluation",
        "",
        f"Run date {as_of.date()}: {len(frame)} alerts over {len(profile)} UKO "
        f"({per_office:.1f} per UKO over the whole period). "
        f"GARCH fits: {stats['fitted']} converged, {stats['failed']} skipped.",
        "",
        "Data is synthetic, and the limits were chosen with the same scenarios used here, so these "
        "figures show the pipeline works as designed and are not real detection accuracy. GARCH "
        "parameters are fitted on the full sample; the regime threshold uses past values only.",
        "",
        "## Days under a 12-month μ ± σ status alert, % per scenario (offices with the metric only)",
        "",
        markdown_table(share_of_days(frame, profile, series, "history")),
        "",
        "## Days under a band alert, % per scenario (offices with the metric only)",
        "",
        markdown_table(share_of_days(frame, profile, series, "band")),
        "",
        "## Days under a drift alert, % per scenario (offices with the metric only)",
        "",
        markdown_table(share_of_days(frame, profile, series, "drift")),
        "",
        f"## Next-day forecast backtest (warn at {FORECAST_ALERT_PROBABILITY:.0%} or more)",
        "",
        "A warning on day T-1 counts as proven when an office inside the limit crosses it on day T. "
        "Recall is the share of crossings warned one day ahead; base rate is how often an office "
        "inside the limit crosses it on a given day. GARCH parameters use the full sample, so "
        "these scores are slightly optimistic.",
        "",
        markdown_table(backtest_table(stats["backtest"])),
        "",
        "## Alerts true on the run date",
        "",
        markdown_table(active_counts(frame, as_of)),
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")
