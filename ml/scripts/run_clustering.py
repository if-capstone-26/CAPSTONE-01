"""Trains the UKO anomaly clustering on ml/data and writes the model, assignments and evaluation report."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from clustering.config import SCENARIO_COLUMN
from clustering.features import as_of_date, build_features, load_series
from clustering.model import assignments, train
from clustering.report import write_report

ML_ROOT = Path(__file__).resolve().parents[1]


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--as-of", help="position date YYYY-MM-DD (default: latest business day)")
    parser.add_argument("--k", type=int, help="number of clusters (default: best silhouette)")
    parser.add_argument("--model", type=Path, default=ML_ROOT / "models" / "anomaly_clustering.json")
    parser.add_argument("--assignments", type=Path, default=ML_ROOT / "reports" / "clustering_assignments.csv")
    parser.add_argument("--report", type=Path, default=ML_ROOT / "reports" / "clustering_evaluation.md")
    return parser.parse_args()


def main() -> int:
    """Builds features, trains, and writes every output."""
    args = parse_args()
    profile, series = load_series(args.data_dir)
    as_of = as_of_date(series, args.as_of)
    features = build_features(profile, series, as_of)

    model, _ = train(features, as_of, k=args.k)
    rows = assignments(model, features, profile)

    model.save(args.model)
    args.assignments.parent.mkdir(parents=True, exist_ok=True)
    rows.to_csv(args.assignments, float_format="%.6f")
    write_report(args.report, model, rows, profile.get(SCENARIO_COLUMN))  # SKENARIO: optional, evaluation only

    print(f"Clustering {model.as_of}: {len(rows)} UKO, {len(model.clusters)} klaster")
    for cluster in model.clusters:
        print(f"  {cluster.id}: {cluster.label} [{cluster.urgency}] - {cluster.size} UKO")
    return 0


if __name__ == "__main__":
    sys.exit(main())
