"""Assigns every UKO to a cluster of the committed model and posts the run to the backend (no refit)."""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

import pandas as pd

from clustering.features import as_of_date, build_features, load_series
from clustering.model import ClusterModel, assignments

ML_ROOT = Path(__file__).resolve().parents[1]
REQUEST_TIMEOUT_SECONDS = 120


def finite_or_none(value: float | None) -> float | None:
    """JSON-safe number: None, NaN and infinities become null."""
    if value is None:
        return None
    value = float(value)
    return value if math.isfinite(value) else None


def split_anomalies(value: object) -> list[str]:
    """Metric codes from the comma-separated `anomalies` column (empty or NaN when none)."""
    if not isinstance(value, str):
        return []
    return [code for code in value.split(",") if code]


def build_payload(model: ClusterModel, rows: pd.DataFrame, as_of: pd.Timestamp, input_hash: str | None = None) -> dict:
    """Backend ingest body: the model's clusters plus one assignment per UKO, and the input hash if given."""
    clusters = [
        {
            "id": cluster.id,
            "label": cluster.label,
            "urgency": cluster.urgency,
            "anomalies": list(cluster.anomalies),
            "centroid": {m: float(cluster.centroid[m]) for m in model.metrics},
            "median": {m: finite_or_none(cluster.median.get(m)) for m in model.metrics},
        }
        for cluster in model.clusters
    ]
    records = [
        {
            "ukoCode": str(code),
            "clusterId": int(row["cluster_id"]),
            "officeType": str(row["tipe"]),
            "urgency": str(row["urgency"]),
            "anomalies": split_anomalies(row["anomalies"]),
            "distance": float(row["distance"]),
            "values": {m: finite_or_none(row[f"value_{m}"]) for m in model.metrics},
            "scores": {m: float(row[f"score_{m}"]) for m in model.metrics},
        }
        for code, row in rows.iterrows()
    ]
    payload = {
        "modelVersion": model.version,
        "asOf": str(pd.Timestamp(as_of).date()),
        "k": model.k,
        "metrics": list(model.metrics),
        "clusters": clusters,
        "assignments": records,
    }
    if input_hash:
        payload["inputHash"] = input_hash
    return payload


def post(url: str, api_key: str, payload: dict) -> dict:
    """Sends the payload to the backend ingest endpoint and returns its JSON reply."""
    request = urllib.request.Request(
        url,
        data=json.dumps(payload, allow_nan=False).encode(),
        headers={"Content-Type": "application/json", "X-Api-Key": api_key},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return json.loads(response.read() or b"{}")


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--model", type=Path, default=ML_ROOT / "models" / "anomaly_clustering.json")
    parser.add_argument("--as-of", help="position date YYYY-MM-DD (default: latest business day)")
    parser.add_argument("--output", type=Path, help="also write the payload as JSON")
    parser.add_argument("--post", help="backend ingest URL, e.g. http://localhost:3000/api/ingest/clusters")
    parser.add_argument("--input-hash", help="sha256 of the inputs, stored by the backend so CI can skip unchanged reruns")
    return parser.parse_args()


def main() -> int:
    """Assigns the latest data to the committed model and delivers the run."""
    args = parse_args()
    model = ClusterModel.load(args.model)
    profile, series = load_series(args.data_dir)
    as_of = as_of_date(series, args.as_of)
    features = build_features(profile, series, as_of)
    payload = build_payload(model, assignments(model, features, profile), as_of, args.input_hash)

    sizes = pd.Series([a["clusterId"] for a in payload["assignments"]]).value_counts()
    print(f"Clustering {payload['asOf']} with {model.version}: {len(payload['assignments'])} UKO")
    for cluster in model.clusters:
        print(f"  {cluster.id}: {cluster.label} [{cluster.urgency}] - {int(sizes.get(cluster.id, 0))} UKO")

    if args.output:
        args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    if args.post:
        api_key = os.environ.get("INGEST_API_KEY", "")
        if not api_key:
            print("INGEST_API_KEY is not set", file=sys.stderr)
            return 1
        try:
            reply = post(args.post, api_key, payload)
        except urllib.error.HTTPError as error:
            print(f"Ingest failed: {error.code} {error.read().decode()}", file=sys.stderr)
            return 1
        print(f"Posted to {args.post}: run {reply.get('runId')}, {reply.get('stored')} assignments")
    return 0


if __name__ == "__main__":
    sys.exit(main())
