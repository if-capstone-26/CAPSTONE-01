"""Rule layer: turns metric values into anomaly scores (robust z in the adverse direction)."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .config import ANOMALY_WARNING, MAD_TO_SIGMA, METRIC_BY_CODE, METRIC_CODES, SCORE_CAP


def fit_reference(features: pd.DataFrame) -> dict[str, dict[str, float]]:
    """Median and robust spread (MAD × 1.4826, std as fallback) of each metric over the offices' finite values."""
    reference = {}
    for code in METRIC_CODES:
        values = features[code][np.isfinite(features[code])]
        median = float(values.median())
        scale = float((values - median).abs().median() * MAD_TO_SIGMA)
        if not np.isfinite(scale) or scale == 0:
            scale = float(values.std()) or 1.0
        reference[code] = {"median": median, "scale": scale}
    return reference


def anomaly_scores(features: pd.DataFrame, reference: dict[str, dict[str, float]]) -> pd.DataFrame:
    """Robust z per metric, counted only in the adverse direction and clipped to [0, SCORE_CAP].

    An infinite value in the adverse direction (denominator <= 0, balance fallen to 0) scores SCORE_CAP.
    NaN means the metric does not apply to the office (no lending, too new) and scores 0.
    """
    scores = pd.DataFrame(index=features.index)
    for code in METRIC_CODES:
        z = (features[code] - reference[code]["median"]) / reference[code]["scale"]
        adverse = -z if METRIC_BY_CODE[code].higher_is_better else z
        scores[code] = adverse.clip(lower=0, upper=SCORE_CAP).fillna(0.0)
    return scores


def flagged_metrics(scores: pd.Series, threshold: float = ANOMALY_WARNING) -> list[str]:
    """Metric codes at or above the threshold, strongest first."""
    strong = scores[scores >= threshold].sort_values(ascending=False)
    return list(strong.index)
