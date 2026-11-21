"""Compares clusters with the ground-truth scenarios in meta/uko_profile.csv (evaluation only)."""

from __future__ import annotations

import pandas as pd
from sklearn.metrics import adjusted_rand_score, normalized_mutual_info_score

from .config import EXPECTED_ANOMALIES, SCENARIO_COLUMN
from .model import ClusterModel


def scenario_labels(profile: pd.DataFrame) -> pd.Series | None:
    """The SKENARIO ground truth of the offices that have one (blank cells dropped), or None when the column is
    missing or every cell is blank (real data has none): a blank column counts the same as no column."""
    if SCENARIO_COLUMN not in profile.columns:
        return None
    labels = profile[SCENARIO_COLUMN].dropna().astype(str).str.strip()
    labels = labels[labels != ""]
    return labels if len(labels) else None


def agreement(scenario: pd.Series, cluster_id: pd.Series) -> dict[str, float]:
    """Adjusted Rand index and normalised mutual information between scenarios and clusters, over the offices
    that have a scenario."""
    cluster_id = cluster_id.reindex(scenario.index)
    return {
        "ari": float(adjusted_rand_score(scenario, cluster_id)),
        "nmi": float(normalized_mutual_info_score(scenario, cluster_id)),
    }


def crosstab(scenario: pd.Series, cluster_id: pd.Series) -> pd.DataFrame:
    """Offices per scenario (rows) and cluster (columns), over the offices that have a scenario."""
    cluster_id = cluster_id.reindex(scenario.index)
    return pd.crosstab(scenario.rename("Skenario"), cluster_id.rename("Klaster"))


def detection(model: ClusterModel, scenario: pd.Series, rows: pd.DataFrame) -> pd.DataFrame:
    """Per scenario: share of offices whose cluster, and whose own scores, show an expected anomaly.

    For `sehat` the expectation is the opposite: a cluster without anomalies.
    """
    anomalies_by_cluster = {c.id: set(c.anomalies) for c in model.clusters}
    table = []
    for name, expected in EXPECTED_ANOMALIES.items():
        members = rows[scenario.reindex(rows.index) == name]
        if members.empty:
            continue
        cluster_sets = members["cluster_id"].map(anomalies_by_cluster)
        own_sets = members["anomalies"].map(lambda text: set(filter(None, text.split(","))))
        if expected:
            by_cluster = cluster_sets.map(lambda s: bool(s & set(expected)))
            by_office = own_sets.map(lambda s: bool(s & set(expected)))
            target = ", ".join(expected)
        else:
            by_cluster = cluster_sets.map(lambda s: not s)
            by_office = own_sets.map(lambda s: not s)
            target = "tanpa anomali"
        table.append(
            {
                "Skenario": name,
                "Jumlah UKO": len(members),
                "Anomali yang diharapkan": target,
                "Terdeteksi lewat klaster": by_cluster.mean(),
                "Terdeteksi lewat skor UKO": by_office.mean(),
            }
        )
    return pd.DataFrame(table)
