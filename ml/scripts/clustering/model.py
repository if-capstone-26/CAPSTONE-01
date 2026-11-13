"""K-Means on anomaly scores, k chosen by silhouette, clusters named by rules; saved as plain JSON."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

from .config import (
    ANOMALY_WARNING,
    K_RANGE,
    MAX_LABEL_METRICS,
    METRIC_BY_CODE,
    METRIC_CODES,
    MODEL_VERSION,
    N_INIT,
    NORMAL_LABEL,
    RANDOM_STATE,
    urgency,
)
from .scoring import anomaly_scores, fit_reference, flagged_metrics


@dataclass
class ClusterProfile:
    id: int
    label: str
    urgency: str
    size: int
    anomalies: list[str]  # metric codes whose centroid score is at least ANOMALY_WARNING
    centroid: dict[str, float]  # mean anomaly score per metric
    median: dict[str, float | None]  # median metric value of the members


@dataclass
class ClusterModel:
    version: str
    as_of: str
    metrics: list[str]
    reference: dict[str, dict[str, float]]
    clusters: list[ClusterProfile]
    k_selection: list[dict[str, float]]

    @property
    def centroids(self) -> np.ndarray:
        return np.array([[c.centroid[m] for m in self.metrics] for c in self.clusters])

    def scores(self, features: pd.DataFrame) -> pd.DataFrame:
        """Anomaly scores against the reference fitted at training time."""
        return anomaly_scores(features, self.reference)[self.metrics]

    def predict(self, features: pd.DataFrame) -> pd.Series:
        """Nearest-centroid cluster id per office."""
        scores = self.scores(features).to_numpy()
        distance = np.linalg.norm(scores[:, None, :] - self.centroids[None, :, :], axis=2)
        return pd.Series(distance.argmin(axis=1), index=features.index, name="cluster_id")

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=1), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "ClusterModel":
        raw = json.loads(path.read_text(encoding="utf-8"))
        raw["clusters"] = [ClusterProfile(**c) for c in raw["clusters"]]
        return cls(**raw)


def fit_kmeans(scores: np.ndarray, k: int) -> KMeans:
    return KMeans(n_clusters=k, n_init=N_INIT, random_state=RANDOM_STATE).fit(scores)


def select_k(scores: np.ndarray, k_range=K_RANGE) -> tuple[int, list[dict[str, float]]]:
    """k with the highest silhouette in `k_range`, plus the table behind the choice."""
    table = []
    for k in k_range:
        fitted = fit_kmeans(scores, k)
        table.append(
            {"k": k, "silhouette": float(silhouette_score(scores, fitted.labels_)), "inertia": float(fitted.inertia_)}
        )
    best = max(table, key=lambda row: row["silhouette"])
    return int(best["k"]), table


def severity_order(centroids: np.ndarray) -> np.ndarray:
    """Cluster order from mildest to most severe (strongest centroid score, then total)."""
    return np.lexsort((centroids.sum(axis=1), centroids.max(axis=1)))


def cluster_label(centroid: pd.Series) -> str:
    """Names a cluster after its strongest anomalies, e.g. "CIR tinggi, BOPO tinggi"."""
    codes = flagged_metrics(centroid)[:MAX_LABEL_METRICS]
    return ", ".join(METRIC_BY_CODE[c].anomaly_phrase for c in codes) or NORMAL_LABEL


def unique_labels(labels: list[str], urgencies: list[str]) -> list[str]:
    """Adds the urgency, then a number, to labels that would otherwise repeat."""
    result = [f"{label} ({u})" if labels.count(label) > 1 else label for label, u in zip(labels, urgencies)]
    seen: dict[str, int] = {}
    for i, label in enumerate(result):
        if result.count(label) > 1:
            seen[label] = seen.get(label, 0) + 1
            result[i] = f"{label} {seen[label]}"
    return result


def profiles(features: pd.DataFrame, scores: pd.DataFrame, assigned: pd.Series) -> list[ClusterProfile]:
    """Describes each cluster: label, urgency, size, centroid scores and members' median values."""
    ids = sorted(assigned.unique())
    centroids = [scores[assigned == i].mean() for i in ids]
    labels = [cluster_label(c) for c in centroids]
    urgencies = [urgency(float(c.max())) for c in centroids]
    labels = unique_labels(labels, urgencies)
    result = []
    for i, centroid, label, level in zip(ids, centroids, labels, urgencies):
        members = features[assigned == i]
        median = {m: (None if pd.isna(v) else float(v)) for m, v in members.median().items()}
        result.append(
            ClusterProfile(
                id=int(i),
                label=label,
                urgency=level,
                size=int(len(members)),
                anomalies=flagged_metrics(centroid, ANOMALY_WARNING),
                centroid={m: float(v) for m, v in centroid.items()},
                median=median,
            )
        )
    return result


def train(features: pd.DataFrame, as_of: pd.Timestamp, k: int | None = None) -> tuple[ClusterModel, pd.Series]:
    """Fits the reference, chooses k (unless given), clusters and labels; returns the model and assignments."""
    reference = fit_reference(features)
    scores = anomaly_scores(features, reference)[list(METRIC_CODES)]
    matrix = scores.to_numpy()
    chosen, table = select_k(matrix)
    k = k or chosen

    fitted = fit_kmeans(matrix, k)
    order = severity_order(fitted.cluster_centers_)
    remap = {old: new for new, old in enumerate(order)}
    assigned = pd.Series([remap[c] for c in fitted.labels_], index=features.index, name="cluster_id")

    model = ClusterModel(
        version=MODEL_VERSION,
        as_of=str(pd.Timestamp(as_of).date()),
        metrics=list(METRIC_CODES),
        reference=reference,
        clusters=profiles(features, scores, assigned),
        k_selection=table,
    )
    # Members' mean is the centroid, so nearest-centroid prediction reproduces the training assignment.
    return model, model.predict(features)


def assignments(model: ClusterModel, features: pd.DataFrame, profile: pd.DataFrame) -> pd.DataFrame:
    """One row per office: identity, cluster, its own anomalies and urgency, values and scores."""
    scores = model.scores(features)
    cluster_id = model.predict(features)
    by_id = {c.id: c for c in model.clusters}
    rows = pd.DataFrame(index=features.index)
    rows["nama"] = profile["NAMA_UKER"]
    rows["tipe"] = profile["TIPE KANTOR"]
    rows["area"] = profile["NAMA AREA"]
    rows["cluster_id"] = cluster_id
    rows["cluster_label"] = cluster_id.map(lambda i: by_id[i].label)
    rows["cluster_urgency"] = cluster_id.map(lambda i: by_id[i].urgency)
    rows["urgency"] = scores.max(axis=1).map(urgency)
    rows["anomalies"] = [",".join(flagged_metrics(scores.loc[o])) for o in scores.index]
    distance = scores.to_numpy() - model.centroids[cluster_id.to_numpy()]
    rows["distance"] = np.linalg.norm(distance, axis=1)
    for code in model.metrics:
        rows[f"value_{code}"] = features[code]
        rows[f"score_{code}"] = scores[code]
    rows.index.name = "kode_uker"
    return rows
