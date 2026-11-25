"""Builds the LLM fine-tuning dataset: one chat example per UKO per month-end (or per week with --period week), split
by UKO into train / val / test JSONL files (see llm/finetune.py). Answers come from the rule-based template with
playbook recommendations, or from a model (--provider ollama); every answer passes the production validator."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from clustering.model import ClusterModel
from llm.clients import PROVIDERS, OllamaError, make_client
from llm.finetune import PERIODS, build_dataset, period_ends, write_dataset
from llm.inputs import load_alerts
from llm.metrics import load_llm_series

ML_ROOT = Path(__file__).resolve().parents[1]


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--cluster-model", type=Path, default=ML_ROOT / "models" / "anomaly_clustering.json")
    parser.add_argument("--ews-alerts", type=Path, help="alerts JSON from run_ews.py --output (none if omitted)")
    parser.add_argument("--period", choices=PERIODS, default="month", help="one example per UKO per month or week")
    parser.add_argument("--count", type=int, help="newest N periods (default: every period the data covers)")
    parser.add_argument("--limit", type=int, help="only the first N UKO (quick checks)")
    parser.add_argument("--provider", choices=PROVIDERS, default="template")
    parser.add_argument("--output-dir", type=Path, default=ML_ROOT / "finetune" / "data")
    return parser.parse_args()


def main() -> int:
    """Builds every example and writes the splits and their statistics."""
    args = parse_args()
    try:
        client = make_client(args.provider)
    except OllamaError as error:
        print(error, file=sys.stderr)
        return 1
    profile, series = load_llm_series(args.data_dir)
    model = ClusterModel.load(args.cluster_model)
    dates = period_ends(series["dpk"].index, args.period, args.count)
    offices = list(profile.index)[: args.limit]

    def progress(day: str, total: int) -> None:
        print(f"{day}: {total} examples so far", flush=True)

    try:
        data = build_dataset(profile, series, model, load_alerts(args.ews_alerts), client, dates, offices,
                             progress=progress)
    except OllamaError as error:
        print(error, file=sys.stderr)
        return 1
    if not data.dates:
        print(f"No {args.period} end is covered by the feature windows; nothing written", file=sys.stderr)
        return 1
    stats = write_dataset(data, args.output_dir, client.name)
    print(f"Fine-tuning dataset ({client.name}): {stats['examples']} examples, {stats['offices']} UKO, "
          f"{len(data.dates)} {args.period} ends ({data.dates[-1]}..{data.dates[0]}), {data.rejected} rejected, "
          f"written to {args.output_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
