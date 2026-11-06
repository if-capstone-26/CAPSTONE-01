"""Runs the daily EWS over ml/data, writes the evaluation report and posts alerts to the backend."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from ews.messages import to_payload
from ews.report import write_report
from ews.rules import detect
from ews.series import build_series, load_profile

ML_ROOT = Path(__file__).resolve().parents[1]
BATCH_SIZE = 150
REQUEST_TIMEOUT_SECONDS = 120


def post_batches(url: str, api_key: str, as_of: str, alerts: list[dict]) -> None:
    """Posts alerts in batches; the first batch replaces what the backend holds."""
    batches = [alerts[i : i + BATCH_SIZE] for i in range(0, len(alerts), BATCH_SIZE)] or [[]]
    for index, batch in enumerate(batches):
        body = json.dumps({"asOf": as_of, "reset": index == 0, "alerts": batch}).encode()
        request = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json", "X-Api-Key": api_key},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS):
            pass


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--report", type=Path, default=ML_ROOT / "reports" / "ews_evaluation.md")
    parser.add_argument("--output", type=Path, help="also write the alerts as JSON")
    parser.add_argument("--post", help="backend ingest URL, e.g. http://localhost:3000/api/ingest/ews")
    parser.add_argument("--no-garch", action="store_true", help="skip the GARCH regime check")
    return parser.parse_args()


def main() -> int:
    """Detects alerts for the latest data and delivers them."""
    args = parse_args()
    profile = load_profile(args.data_dir)
    series = build_series(args.data_dir, profile.index)
    as_of = series["dpk"].index[-1]

    episodes, stats = detect(series, with_garch=not args.no_garch)
    alerts = [to_payload(episode, as_of) for episode in episodes]
    print(
        f"EWS {as_of.date()}: {len(alerts)} alerts, GARCH "
        f"{stats['fitted']} fitted, {stats['failed']} skipped"
    )

    args.report.parent.mkdir(parents=True, exist_ok=True)
    write_report(args.report, episodes, profile, series, stats, as_of)
    if args.output:
        args.output.write_text(json.dumps(alerts, ensure_ascii=False, indent=1), encoding="utf-8")
    if args.post:
        api_key = os.environ.get("INGEST_API_KEY", "")
        if not api_key:
            print("INGEST_API_KEY is not set", file=sys.stderr)
            return 1
        try:
            post_batches(args.post, api_key, str(as_of.date()), alerts)
        except urllib.error.HTTPError as error:
            print(f"Ingest failed: {error.code} {error.read().decode()}", file=sys.stderr)
            return 1
        print(f"Posted to {args.post}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
