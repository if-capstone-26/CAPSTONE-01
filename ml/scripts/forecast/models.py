"""One-day-ahead forecasters sharing one interface: contexts (series, days) in, quantiles (series, 3) out."""

from __future__ import annotations

from typing import Protocol

import numpy as np
import pandas as pd
from scipy.stats import norm

from .config import (
    CHRONOS_BATCH_SIZE,
    CHRONOS_MODEL,
    DIFF_WINDOW,
    EWMA_LAMBDA,
    EWMA_MIN_OBS,
    EWMA_TREND_SPAN,
    QUANTILES,
)


class Forecaster(Protocol):
    name: str

    def predict(self, contexts: np.ndarray) -> np.ndarray: ...


def last_finite(contexts: np.ndarray) -> np.ndarray:
    """The latest non-NaN value of each row."""
    frame = pd.DataFrame(contexts.T)
    return frame.ffill().iloc[-1].to_numpy()


def ordered(quantiles: np.ndarray) -> np.ndarray:
    """Sorts each row so lower <= median <= upper, and keeps values non-negative like the series they forecast."""
    return np.clip(np.sort(quantiles, axis=1), 0, None)


class NaiveForecaster:
    """Tomorrow equals today; the band is the spread of recent one-day changes."""

    name = "naive"

    def predict(self, contexts: np.ndarray) -> np.ndarray:
        """Forecasts the last value with an empirical change interval."""
        last = last_finite(contexts)
        diffs = np.diff(contexts[:, -(DIFF_WINDOW + 1) :], axis=1)
        low, high = QUANTILES[0], QUANTILES[-1]
        with np.errstate(all="ignore"):
            spread = np.nanquantile(diffs, [low, high], axis=1)
        spread = np.nan_to_num(spread)
        return ordered(np.stack([last + spread[0], last, last + spread[1]], axis=1))


class EwmaForecaster:
    """Recent drift (EWMA of daily changes) with an EWMA volatility band; no fitted parameters."""

    name = "ewma"

    def predict(self, contexts: np.ndarray) -> np.ndarray:
        """Forecasts last value plus drift, with a normal band from the EWMA spread of changes."""
        last = last_finite(contexts)
        diffs = pd.DataFrame(np.diff(contexts, axis=1).T)
        drift = diffs.ewm(span=EWMA_TREND_SPAN, min_periods=EWMA_TREND_SPAN, ignore_na=True).mean().iloc[-1]
        spread = diffs.ewm(alpha=1 - EWMA_LAMBDA, min_periods=EWMA_MIN_OBS, ignore_na=True).std().iloc[-1]
        drift = np.nan_to_num(drift.to_numpy())
        spread = np.nan_to_num(spread.to_numpy())
        median = last + drift
        z = norm.ppf(QUANTILES[-1])
        return ordered(np.stack([median - z * spread, median, median + z * spread], axis=1))


class ChronosForecaster:
    """Pretrained Chronos-Bolt, used zero-shot: it reads each history and forecasts without training."""

    name = "chronos"

    def __init__(self, model_id: str = CHRONOS_MODEL, batch_size: int = CHRONOS_BATCH_SIZE):
        import torch
        from chronos import BaseChronosPipeline

        self._torch = torch
        self.batch_size = batch_size
        self.model_id = model_id
        self.pipeline = BaseChronosPipeline.from_pretrained(model_id, device_map="cpu", torch_dtype=torch.float32)

    def predict(self, contexts: np.ndarray) -> np.ndarray:
        """Forecasts the requested quantiles one day ahead, in batches."""
        parts = []
        for start in range(0, len(contexts), self.batch_size):
            batch = self._torch.tensor(contexts[start : start + self.batch_size], dtype=self._torch.float32)
            with self._torch.no_grad():
                quantiles, _ = self.pipeline.predict_quantiles(
                    batch, prediction_length=1, quantile_levels=list(QUANTILES)
                )
            parts.append(quantiles[:, 0, :].numpy().astype(np.float64))
        if not parts:
            return np.empty((0, len(QUANTILES)))
        return ordered(np.concatenate(parts))


def make_forecasters(names: list[str]) -> list[Forecaster]:
    """Builds the named forecasters; Chronos is skipped with a note when its packages are missing."""
    built: list[Forecaster] = []
    for name in names:
        if name == "naive":
            built.append(NaiveForecaster())
        elif name == "ewma":
            built.append(EwmaForecaster())
        elif name == "chronos":
            try:
                built.append(ChronosForecaster())
            except ImportError as error:
                print(f"Chronos unavailable ({error}); install requirements-forecast.txt to use it")
        else:
            raise ValueError(f"unknown model {name}")
    return built
