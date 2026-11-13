"""Anomaly clustering of UKO: rule-based anomaly scores per metric, grouped by K-Means and named by rules.

Pipeline: features.py (metric values per office) -> scoring.py (robust z in the adverse direction) ->
model.py (K-Means, k by silhouette, rule-based labels) -> evaluate.py / report.py.
"""

from .model import ClusterModel, train

__all__ = ["ClusterModel", "train"]
