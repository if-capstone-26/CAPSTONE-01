"""Writes the forecast backtest report: accuracy and interval coverage per series and model."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .config import QUANTILES, SERIES


def markdown_table(frame: pd.DataFrame) -> str:
    """Renders a frame as a Markdown table."""
    header = "| " + " | ".join(str(column) for column in frame.columns) + " |"
    rule = "| " + " | ".join("---" for _ in frame.columns) + " |"
    rows = ["| " + " | ".join(str(value) for value in row) + " |" for row in frame.to_numpy()]
    return "\n".join([header, rule, *rows])


def score_table(scores: pd.DataFrame, chosen: dict[str, str]) -> pd.DataFrame:
    """One row per series: WAPE and coverage of every model, plus the model used for the live forecast."""
    labels = {series.id: series.label for series in SERIES}
    wape = scores.pivot(index="series", columns="model", values="wape") * 100
    coverage = scores.pivot(index="series", columns="model", values="coverage") * 100
    table = pd.DataFrame(index=[series.id for series in SERIES if series.id in wape.index])
    table.insert(0, "Seri", [labels[key] for key in table.index])
    for model in wape.columns:
        table[f"WAPE {model} (%)"] = wape[model].round(3)
    for model in coverage.columns:
        table[f"Cakupan {model} (%)"] = coverage[model].round(1)
    table["Model dipakai"] = [chosen.get(key, "-") for key in table.index]
    return table


def write_report(
    path: Path,
    scores: pd.DataFrame,
    chosen: dict[str, str],
    as_of: pd.Timestamp,
    days: int,
    models: list[str],
) -> None:
    """Writes the Markdown report of one forecast run."""
    band = f"{int(QUANTILES[0] * 100)}–{int(QUANTILES[-1] * 100)}%"
    body = [
        "# Evaluasi Prediksi t+1",
        "",
        f"Data sampai {as_of.date()}; backtest {days} hari terakhir, tiap hari diprediksi dari riwayat sebelumnya.",
        f"Model yang diuji: {', '.join(models)}. Rentang prediksi = kuantil {band}, jadi cakupan ideal ≈ "
        f"{round((QUANTILES[-1] - QUANTILES[0]) * 100)}%.",
        "",
        "WAPE = Σ|aktual − prediksi| / Σ|aktual| (lebih kecil lebih baik). Per seri dipakai model dengan WAPE",
        "terendah; jika seri tidak bisa dinilai, dipakai `naive`. Jalankan ulang pada data asli saat serah terima.",
        "",
    ]
    if len(scores):
        body.append(markdown_table(score_table(scores, chosen)))
    else:
        body.append("Backtest dilewati.")
    path.write_text("\n".join(body) + "\n", encoding="utf-8")
