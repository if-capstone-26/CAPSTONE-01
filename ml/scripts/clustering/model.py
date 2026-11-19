"""K-Means on anomaly scores, k chosen by silhouette, clusters named by rules; saved as plain JSON.

K-Means centres whose scores are all below ANOMALY_WARNING describe the same thing, offices without anomalies,
so they are merged into one "Normal" cluster (id 0). The other centres become anomaly clusters 1..n, ordered from
mildest to most severe. Every assignment, training included, comes from `ClusterModel.predict`, so the cluster
sizes in the JSON always match the assignment CSV.

`predict` takes the nearest centre, with one rule on top: an office's cluster must name at least one of its
critical metrics, so a critical office is never left in Normal. K-Means only forms clusters for anomaly patterns
that are common enough, so an office with one extreme but rare anomaly (e.g. its loans falling to zero) can sit
nearer the Normal centre, or a centre about another metric, than any centre naming it. Such an office goes to the
nearest anomaly cluster that names its worst critical metric (then its next one), or to the nearest anomaly
cluster when none names any of them.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

from .config import (
    ANOMALY_CRITICAL,
    K_RANGE,
    MIN_ANOMALY_GROUP,
    MAX_LABEL_METRICS,
    METRIC_BY_CODE,
    METRIC_CODES,
    MODEL_VERSION,
    N_INIT,
    NORMAL_LABEL,
    RANDOM_STATE,
    URGENCY_NAMES,
    urgency,
)
from .scoring import anomaly_scores, fit_reference, flagged_metrics

NORMAL_ID = 0


@dataclass
class ClusterProfile:
    id: int
    label: str
    urgency: str
    size: int
    anomalies: list[str]  # metric codes whose centre score is at least ANOMALY_WARNING
    centers: list[dict[str, float]]  # K-Means centre(s) used to predict; Normal may hold several
    centroid: dict[str, float]  # mean anomaly score of the members
    median: dict[str, float | None]  # median metric value of the members (None when not finite)


@dataclass
class ClusterModel:
    version: str
    as_of: str
    k: int  # K-Means k, before merging the anomaly-free centres into Normal
    k_selected_by: str  # "silhouette" or "--k"
    metrics: list[str]
    reference: dict[str, dict[str, float]]
    clusters: list[ClusterProfile]
    k_selection: list[dict]  # k, silhouette, inertia, missing (required metrics without a cluster)

    def center_table(self) -> tuple[np.ndarray, np.ndarray]:
        """All centres as a matrix, and the cluster id of each row."""
        rows = [(c.id, [center[m] for m in self.metrics]) for c in self.clusters for center in c.centers]
        return np.array([r[1] for r in rows]), np.array([r[0] for r in rows])

    def scores(self, features: pd.DataFrame) -> pd.DataFrame:
        """Anomaly scores against the reference fitted at training time."""
        return anomaly_scores(features, self.reference)[self.metrics]

    def predict(self, features: pd.DataFrame) -> pd.Series:
        """Cluster id per office: the nearest centre, unless that cluster names none of the office's critical
        metrics (Normal names none); then `critical_cluster`."""
        scores = self.scores(features)
        centers, ids = self.center_table()
        assigned = nearest(scores.to_numpy(), centers, ids, features.index)
        by_id = {c.id: c for c in self.clusters}
        for office in assigned.index[scores.max(axis=1) >= ANOMALY_CRITICAL]:
            critical = flagged_metrics(scores.loc[office], ANOMALY_CRITICAL)
            if not set(critical) & set(by_id[assigned[office]].anomalies):
                assigned[office] = self.critical_cluster(scores.loc[office])
        return assigned

    def critical_cluster(self, scores: pd.Series) -> int:
        """Anomaly cluster of a critical office: the nearest one naming its worst critical metric (then the next),
        else the nearest anomaly cluster."""
        anomalous = self.clusters[1:]
        if not anomalous:
            return NORMAL_ID
        for code in flagged_metrics(scores, ANOMALY_CRITICAL):
            naming = [c for c in anomalous if code in c.anomalies]
            if naming:
                return nearest_cluster(scores, naming, self.metrics)
        return nearest_cluster(scores, anomalous, self.metrics)

    def distance(self, features: pd.DataFrame) -> pd.Series:
        """Distance from each office to the nearest centre of the cluster `predict` puts it in."""
        scores = self.scores(features)
        assigned = self.predict(features)
        by_id = {c.id: c for c in self.clusters}
        return pd.Series(
            [center_distance(scores.loc[o], by_id[i].centers, self.metrics) for o, i in assigned.items()],
            index=features.index,
            name="distance",
        )

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(asdict(self), ensure_ascii=False, indent=1, allow_nan=False), encoding="utf-8")

    @classmethod
    def load(cls, path: Path) -> "ClusterModel":
        raw = json.loads(path.read_text(encoding="utf-8"))
        raw["clusters"] = [ClusterProfile(**c) for c in raw["clusters"]]
        return cls(**raw)


def nearest(scores: np.ndarray, centers: np.ndarray, ids: np.ndarray, index: pd.Index) -> pd.Series:
    distance = np.linalg.norm(scores[:, None, :] - centers[None, :, :], axis=2)
    return pd.Series(ids[distance.argmin(axis=1)], index=index, name="cluster_id")


def center_distance(scores: pd.Series, centers: list[dict[str, float]], metrics: list[str]) -> float:
    """Distance from one office's scores to the nearest of the given centres."""
    point = scores[metrics].to_numpy(dtype=float)
    return min(float(np.linalg.norm(point - np.array([c[m] for m in metrics]))) for c in centers)


def nearest_cluster(scores: pd.Series, clusters: list[ClusterProfile], metrics: list[str]) -> int:
    """Id of the cluster (among `clusters`) with the nearest centre."""
    return min(clusters, key=lambda c: center_distance(scores, c.centers, metrics)).id


def fit_kmeans(scores: np.ndarray, k: int) -> KMeans:
    return KMeans(n_clusters=k, n_init=N_INIT, random_state=RANDOM_STATE).fit(scores)


def required_metrics(scores: pd.DataFrame) -> set[str]:
    """Metrics that are critical at MIN_ANOMALY_GROUP offices or more: each should get a cluster of its own."""
    counts = (scores >= ANOMALY_CRITICAL).sum()
    return set(counts[counts >= MIN_ANOMALY_GROUP].index)


def named_metrics(fitted: KMeans, columns: list[str]) -> set[str]:
    """Metrics flagged by at least one centre of the fit."""
    centers = pd.DataFrame(fitted.cluster_centers_, columns=columns)
    return {code for _, row in centers.iterrows() for code in flagged_metrics(row)}


def k_row(scores: pd.DataFrame, fitted: KMeans) -> dict:
    required = required_metrics(scores)
    return {
        "k": int(fitted.n_clusters),
        "silhouette": float(silhouette_score(scores.to_numpy(), fitted.labels_)),
        "inertia": float(fitted.inertia_),
        "missing": sorted(required - named_metrics(fitted, list(scores.columns))),
    }


def select_k(scores: pd.DataFrame, k_range=K_RANGE) -> tuple[KMeans, list[dict]]:
    """The fit with the highest silhouette among the k that leave no required metric out (all k if none does),
    plus the table behind the choice."""
    fits = [fit_kmeans(scores.to_numpy(), k) for k in k_range]
    table = [k_row(scores, fitted) for fitted in fits]
    candidates = [i for i, row in enumerate(table) if not row["missing"]] or list(range(len(fits)))
    best = max(candidates, key=lambda i: table[i]["silhouette"])
    return fits[best], table


def check_k(k: int, offices: int) -> None:
    if not 2 <= k < offices:
        raise ValueError(f"--k must be between 2 and {offices - 1} (number of UKO - 1), got {k}")


def severity_order(centers: np.ndarray) -> np.ndarray:
    """Centre order from mildest to most severe (strongest score, then total)."""
    return np.lexsort((centers.sum(axis=1), centers.max(axis=1)))


def cluster_label(center: pd.Series) -> str:
    """Names a cluster after its strongest anomalies, e.g. "CIR tinggi, BOPO tinggi"."""
    codes = flagged_metrics(center)[:MAX_LABEL_METRICS]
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


def group_centers(centers: pd.DataFrame) -> list[pd.DataFrame]:
    """Normal first (every anomaly-free centre, or the all-zero point if there is none), then each anomaly
    centre on its own from mildest to most severe."""
    has_anomaly = centers.apply(lambda row: bool(flagged_metrics(row)), axis=1)
    normal = centers[~has_anomaly]
    if normal.empty:
        normal = pd.DataFrame([np.zeros(centers.shape[1])], columns=centers.columns)
    anomalous = centers[has_anomaly]
    order = severity_order(anomalous.to_numpy())
    return [normal, *(anomalous.iloc[[i]] for i in order)]


def finite_median(members: pd.DataFrame) -> dict[str, float | None]:
    return {m: (float(v) if np.isfinite(v) else None) for m, v in members.median().items()}


def build_clusters(groups: list[pd.DataFrame]) -> list[ClusterProfile]:
    """Cluster shells (label, urgency, anomalies, centres); sizes and member statistics are filled later."""
    anomaly_centers = [g.iloc[0] for g in groups[1:]]
    levels = [urgency(float(c.max())) for c in anomaly_centers]
    labels = unique_labels([cluster_label(c) for c in anomaly_centers], levels)
    clusters = [ClusterProfile(NORMAL_ID, NORMAL_LABEL, URGENCY_NAMES[0], 0, [], [], {}, {})]
    for i, (center, label, level) in enumerate(zip(anomaly_centers, labels, levels), start=1):
        clusters.append(ClusterProfile(i, label, level, 0, flagged_metrics(center), [], {}, {}))
    for cluster, group in zip(clusters, groups):
        cluster.centers = [{m: float(v) for m, v in row.items()} for _, row in group.iterrows()]
    return clusters


def describe_members(
    clusters: list[ClusterProfile], features: pd.DataFrame, scores: pd.DataFrame, assigned: pd.Series
) -> None:
    for cluster in clusters:
        members = assigned == cluster.id
        cluster.size = int(members.sum())
        mean = scores[members].mean() if cluster.size else pd.DataFrame(cluster.centers).mean()
        cluster.centroid = {m: float(v) for m, v in mean.items()}
        cluster.median = finite_median(features[members])


def train(features: pd.DataFrame, as_of: pd.Timestamp, k: int | None = None) -> tuple[ClusterModel, pd.Series]:
    """Fits the reference, chooses k by silhouette (or uses the given k), clusters and labels.

    Returns the model and its `predict` of the training features, the single source of every assignment.
    """
    reference = fit_reference(features)
    scores = anomaly_scores(features, reference)[list(METRIC_CODES)]
    if k is None:
        fitted, table = select_k(scores)
        selected_by = "silhouette"
    else:
        check_k(k, len(scores))
        fitted = fit_kmeans(scores.to_numpy(), k)
        table = [k_row(scores, fitted)]
        selected_by = "--k"

    centers = pd.DataFrame(fitted.cluster_centers_, columns=list(METRIC_CODES))
    model = ClusterModel(
        version=MODEL_VERSION,
        as_of=str(pd.Timestamp(as_of).date()),
        k=int(fitted.n_clusters),
        k_selected_by=selected_by,
        metrics=list(METRIC_CODES),
        reference=reference,
        clusters=build_clusters(group_centers(centers)),
        k_selection=table,
    )
    assigned = model.predict(features)
    describe_members(model.clusters, features, scores, assigned)
    return model, assigned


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
    rows["distance"] = model.distance(features)
    for code in model.metrics:
        rows[f"value_{code}"] = features[code]
        rows[f"score_{code}"] = scores[code]
    rows.index.name = "kode_uker"
    return rows
