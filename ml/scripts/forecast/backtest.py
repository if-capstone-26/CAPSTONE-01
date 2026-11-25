"""Rolling one-day-ahead backtest: each of the last N days is forecast from the history before it."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .models import Forecaster
from .series import contexts

SIMPLEST_FIRST = ("naive", "ewma", "chronos")


def stacked_contexts(frames: dict[str, pd.DataFrame], end: int, length: int) -> tuple[np.ndarray, list[tuple[str, str]]]:
    """Every series' history up to row `end` in one array, with the (series, office) of each row."""
    blocks, keys = [], []
    for series_id, frame in frames.items():
        if frame.shape[1] == 0:
            continue
        blocks.append(contexts(frame, end, length))
        keys.extend((series_id, office) for office in frame.columns)
    if not blocks:
        return np.empty((0, length)), keys
    return np.concatenate(blocks), keys


def run_backtest(
    forecasters: list[Forecaster], frames: dict[str, pd.DataFrame], days: int, length: int
) -> pd.DataFrame:
    """Forecasts each of the last `days` days from the day before and returns one row per forecast."""
    total = len(next(iter(frames.values())).index)
    actuals = {key: frame.to_numpy(dtype=np.float64) for key, frame in frames.items()}
    columns = {key: {office: i for i, office in enumerate(frame.columns)} for key, frame in frames.items()}
    rows = []
    for end in range(max(0, total - days - 1), total - 1):
        history, keys = stacked_contexts(frames, end, length)
        actual = np.array([actuals[s][end + 1, columns[s][o]] for s, o in keys])
        for forecaster in forecasters:
            quantiles = forecaster.predict(history)
            rows.append(
                pd.DataFrame(
                    {
                        "model": forecaster.name,
                        "series": [s for s, _ in keys],
                        "office": [o for _, o in keys],
                        "end": end,
                        "actual": actual,
                        "lower": quantiles[:, 0],
                        "median": quantiles[:, 1],
                        "upper": quantiles[:, 2],
                    }
                )
            )
    result = pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()
    return result[np.isfinite(result["actual"])] if len(result) else result


def score(results: pd.DataFrame) -> pd.DataFrame:
    """WAPE, MAE and 80% interval coverage per series and model."""
    error = (results["actual"] - results["median"]).abs()
    inside = (results["actual"] >= results["lower"]) & (results["actual"] <= results["upper"])
    frame = results.assign(error=error, inside=inside, scale=results["actual"].abs())
    grouped = frame.groupby(["series", "model"])
    scores = pd.DataFrame(
        {
            "wape": grouped["error"].sum() / grouped["scale"].sum().replace(0, np.nan),
            "mae": grouped["error"].mean(),
            "coverage": grouped["inside"].mean(),
            "forecasts": grouped.size(),
        }
    )
    return scores.reset_index()


def choose_models(scores: pd.DataFrame) -> dict[str, str]:
    """Picks the lowest-WAPE model per series; ties go to the simpler model."""
    rank = {name: i for i, name in enumerate(SIMPLEST_FIRST)}
    ordered = scores.assign(rank=scores["model"].map(rank)).sort_values(["series", "wape", "rank"])
    best = ordered.dropna(subset=["wape"]).groupby("series").head(1)
    return dict(zip(best["series"], best["model"]))
