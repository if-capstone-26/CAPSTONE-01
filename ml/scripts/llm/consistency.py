"""Checks that the text uses the given numbers correctly, beyond "the number exists in the input":
a comparison with the cluster median matches the code's comparison, a "batas" (limit) is a real EWS ceiling,
a MoM / YTD change is the metric's own change with its own unit, an insight mentions an EWS alert only when the
metric has one, and its trend word matches the computed trend."""

from __future__ import annotations

import re

from .config import METRIC_BY_KEY
from .formatting import value_text
from .inputs import NO_LIMIT, limit_text

NUMBER = r"[+\-−]?\d[\d.,]*"
POSITION_WORDS = {
    "di atas": "above",
    "lebih tinggi dari": "above",
    "di bawah": "below",
    "lebih rendah dari": "below",
    "sama dengan": "equal",
    "setara dengan": "equal",
}
POSITION = re.compile(
    r"(" + "|".join(POSITION_WORDS) + r")\s+(?:batas\s+" + NUMBER + r"\s*%\s+(?:dan|serta)\s+)?median",
    re.IGNORECASE,
)
LIMIT = re.compile(r"batas\s+(" + NUMBER + r")\s*%", re.IGNORECASE)
CHANGE = re.compile(r"(" + NUMBER + r")\s*(%|pp)\s*\)?\s*(MoM|YTD)", re.IGNORECASE)
ALERT = re.compile(r"\balert\b", re.IGNORECASE)
TREND_WORDS = {"membaik": "improving", "stabil": "stable", "memburuk": "worsening"}
TREND_WORD = re.compile(r"\b(" + "|".join(TREND_WORDS) + r")\b", re.IGNORECASE)
TREND_NAMES = {trend: word for word, trend in TREND_WORDS.items()}
POSITION_NAMES = {"above": "di atas", "below": "di bawah", "equal": "sama dengan"}


def unsigned(number: str) -> str:
    return number.lstrip("+-−")


def sign(number: str) -> str | None:
    return {"+": "+", "-": "−", "−": "−"}.get(number[:1])


def ceilings(key: str) -> set[str]:
    metric = METRIC_BY_KEY[key]
    limits = (metric.ceiling_warning, metric.ceiling_critical)
    return {unsigned(value_text(v, "ratio")[:-1]) for v in limits if v is not None}


def change_parts(display: str | None) -> tuple[str, str, str | None] | None:
    """"+0,6 pp" -> ("0,6", "pp", "+")."""
    if not display:
        return None
    number, _, unit = display.partition(" ") if display.endswith("pp") else (display[:-1], "", "%")
    return unsigned(number), unit.strip() or "%", sign(number)


def change_errors(path: str, text: str, metrics: list[dict]) -> list[str]:
    errors = []
    for number, unit, period in CHANGE.findall(text):
        field = "mom_change" if period.upper() == "MOM" else "ytd_change"
        expected = [change_parts(m["display"][field]) for m in metrics]
        found = (unsigned(number), unit.lower(), sign(number))
        ok = any(e and e[0] == found[0] and e[1] == found[1] and (found[2] is None or found[2] == e[2]) for e in expected)
        if not ok:
            shown = [m["display"][field] for m in metrics if m["display"][field]]
            hint = f"; yang benar: {', '.join(shown)}" if len(metrics) == 1 and shown else ""
            errors.append(f"{path}: '{number}{' ' if unit == 'pp' else ''}{unit} {period}' bukan perubahan {period} "
                          f"di input{hint}")
    return errors


def limit_errors(path: str, text: str, keys: list[str]) -> list[str]:
    allowed = set().union(*(ceilings(k) for k in keys)) if keys else set()
    if len(keys) == 1:
        metric = METRIC_BY_KEY[keys[0]]
        limit = limit_text(metric)
        hint = f"{metric.label} tidak punya batas EWS, hapus kata 'batas'" if limit == NO_LIMIT             else f"batas_ews {metric.label}: {limit}"
    else:
        hint = "pakai angka dari field batas_ews metrik yang dibahas, atau hapus kata 'batas'"
    return [
        f"{path}: 'batas {number}%' bukan batas EWS; {hint}"
        for number in LIMIT.findall(text)
        if unsigned(number) not in allowed
    ]


def position_errors(path: str, text: str, metric: dict) -> list[str]:
    actual = metric.get("median_position")
    errors = []
    for words in POSITION.findall(text):
        claimed = POSITION_WORDS[words.lower()]
        if actual and claimed != actual:
            errors.append(f"{path}: tertulis '{words} median' padahal nilainya {POSITION_NAMES[actual]} median "
                          f"klaster; salin dari field dibanding_median")
    return errors


def alert_errors(path: str, text: str, metric: dict) -> list[str]:
    has_alert = any("alert" in reason for reason in metric["urgency_basis"])
    if ALERT.search(text) and not has_alert:
        return [f"{path}: {metric['label']} tidak punya alert EWS di urgency_basis; jangan sebut alert"]
    return []


def trend_errors(path: str, text: str, metric: dict) -> list[str]:
    return [
        f"{path}: tertulis '{word}' padahal trend {metric['label']} {TREND_NAMES[metric['trend']]}"
        for word in TREND_WORD.findall(text)
        if TREND_WORDS[word.lower()] != metric["trend"]
    ]


def consistency_errors(output: dict, payload: dict) -> list[str]:
    """Every misuse of a number in the summary, insights and recommendation titles."""
    metrics = payload["metrics"]
    by_key = {m["key"]: m for m in metrics}
    keys = list(by_key)
    errors = []
    for item in output["metrics"]:
        metric = by_key[item["key"]]
        path = f"metrics.{item['key']}"
        errors += position_errors(path, item["insight"], metric)
        errors += limit_errors(path, item["insight"], [metric["key"]])
        errors += change_errors(path, item["insight"], [metric])
        errors += alert_errors(path, item["insight"], metric)
        errors += trend_errors(path, item["insight"], metric)
    others = [("summary", output["summary"])]
    others += [(f"recommendations[{i}].title", r["title"]) for i, r in enumerate(output["recommendations"])]
    for path, text in others:
        errors += limit_errors(path, text, keys)
        errors += change_errors(path, text, metrics)
    return errors
