"""Forecasts t+1 for every dashboard trend series per UKO, writes the backtest report and posts to the backend."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

from forecast.backtest import choose_models, run_backtest, score, stacked_contexts
from forecast.config import BACKTEST_DAYS, CONTEXT_DAYS, MODEL_NAMES
from forecast.models import make_forecasters
from forecast.report import write_report
from forecast.series import build_series, load_offices

ML_ROOT = Path(__file__).resolve().parents[1]
BATCH_SIZE = 300
REQUEST_TIMEOUT_SECONDS = 120
FALLBACK_MODEL = "naive"


def batch_bodies(as_of: str, forecasts: list[dict], input_hash: str | None = None) -> list[dict]:
    """Ingest bodies: the first replaces what the backend holds, the last carries the input hash (if any)."""
    batches = [forecasts[i : i + BATCH_SIZE] for i in range(0, len(forecasts), BATCH_SIZE)] or [[]]
    bodies = [{"asOf": as_of, "reset": index == 0, "forecasts": batch} for index, batch in enumerate(batches)]
    if input_hash:
        bodies[-1]["inputHash"] = input_hash
    return bodies


def post_batches(url: str, api_key: str, as_of: str, forecasts: list[dict], input_hash: str | None = None) -> None:
    """Posts forecasts in batches, so the backend only records the input hash once every batch has landed."""
    for body in batch_bodies(as_of, forecasts, input_hash):
        request = urllib.request.Request(
            url,
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "X-Api-Key": api_key},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS):
            pass


def forecast_next_day(
    forecasters: dict, frames: dict[str, pd.DataFrame], chosen: dict[str, str], length: int
) -> list[dict]:
    """Forecasts the day after the latest data with the chosen model of each series."""
    index = next(iter(frames.values())).index
    target = (index[-1] + pd.Timedelta(days=1)).date().isoformat()
    rows = []
    for name, forecaster in forecasters.items():
        assigned = {key: frame for key, frame in frames.items() if chosen.get(key, FALLBACK_MODEL) == name}
        history, keys = stacked_contexts(assigned, len(index) - 1, length)
        if not keys:
            continue
        quantiles = forecaster.predict(history)
        for (series, office), (lower, median, upper) in zip(keys, quantiles):
            if not np.isfinite([lower, median, upper]).all():
                continue
            rows.append(
                {
                    "ukoCode": office,
                    "series": series,
                    "date": target,
                    "value": round(float(median), 6),
                    "lower": round(float(lower), 6),
                    "upper": round(float(upper), 6),
                    "model": name,
                }
            )
    return rows


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--report", type=Path, default=ML_ROOT / "reports" / "forecast_evaluation.md")
    parser.add_argument(
        "--model",
        choices=["auto", *MODEL_NAMES],
        default="auto",
        help="auto backtests every available model and picks the best per series",
    )
    parser.add_argument("--backtest-days", type=int, default=BACKTEST_DAYS)
    parser.add_argument("--context-days", type=int, default=CONTEXT_DAYS)
    parser.add_argument("--output", type=Path, help="also write the forecasts as JSON")
    parser.add_argument("--post", help="backend ingest URL, e.g. http://localhost:3000/api/ingest/forecasts")
    parser.add_argument("--input-hash", help="sha256 of the inputs, stored by the backend so CI can skip unchanged reruns")
    return parser.parse_args()


def main() -> int:
    """Backtests, forecasts the next day and delivers the result."""
    args = parse_args()
    started = time.perf_counter()
    frames = build_series(args.data_dir, load_offices(args.data_dir))
    as_of = next(iter(frames.values())).index[-1]

    names = list(MODEL_NAMES) if args.model == "auto" else [args.model]
    if FALLBACK_MODEL not in names:
        names.append(FALLBACK_MODEL)
    forecasters = {forecaster.name: forecaster for forecaster in make_forecasters(names)}
    if args.model != "auto" and args.model not in forecasters:
        print(f"Model {args.model} is not available", file=sys.stderr)
        return 1

    scores = pd.DataFrame()
    if args.backtest_days > 0:
        results = run_backtest(list(forecasters.values()), frames, args.backtest_days, args.context_days)
        scores = score(results)
    if args.model == "auto":
        chosen = choose_models(scores) if len(scores) else {}
    else:
        chosen = {key: args.model for key in frames}

    forecasts = forecast_next_day(forecasters, frames, chosen, args.context_days)
    used = pd.Series([row["model"] for row in forecasts], dtype=str).value_counts().to_dict()
    print(
        f"Forecast {as_of.date()} -> t+1: {len(forecasts)} series, models {used}, "
        f"{time.perf_counter() - started:.0f}s"
    )

    args.report.parent.mkdir(parents=True, exist_ok=True)
    write_report(args.report, scores, chosen, as_of, args.backtest_days, list(forecasters))
    if args.output:
        args.output.write_text(json.dumps(forecasts, indent=1), encoding="utf-8")
    if args.post:
        api_key = os.environ.get("INGEST_API_KEY", "")
        if not api_key:
            print("INGEST_API_KEY is not set", file=sys.stderr)
            return 1
        try:
            post_batches(args.post, api_key, str(as_of.date()), forecasts, args.input_hash)
        except urllib.error.HTTPError as error:
            print(f"Ingest failed: {error.code} {error.read().decode()}", file=sys.stderr)
            return 1
        print(f"Posted to {args.post}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
