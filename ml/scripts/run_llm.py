"""Writes an LLM summary, per-metric insights and recommendations for each UKO, and optionally posts them as
recommendation runs to the backend (POST /api/ingest/runs)."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

from clustering.features import as_of_date
from clustering.model import ClusterModel
from llm.clients import PROVIDERS, OllamaError, make_client
from llm.config import PROMPT_VERSION
from llm.generate import generate
from llm.ingest import IngestRejected, completes_delivery, post_run, run_payload
from llm.inputs import build_context, build_input, load_alerts
from llm.metrics import load_llm_series

ML_ROOT = Path(__file__).resolve().parents[1]


def env_codes(text: str) -> list[int] | None:
    codes = [int(code) for code in text.replace(",", " ").split()]
    return codes or None


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--cluster-model", type=Path, default=ML_ROOT / "models" / "anomaly_clustering.json")
    parser.add_argument("--ews-alerts", type=Path, help="alerts JSON from run_ews.py --output (none if omitted)")
    parser.add_argument("--as-of", help="position date YYYY-MM-DD (default: latest data date)")
    parser.add_argument(
        "--uko",
        nargs="+",
        type=int,
        default=env_codes(os.environ.get("LLM_UKO_CODES", "")),
        help="UKO codes to process (default: LLM_UKO_CODES, comma-separated; all UKO when empty)",
    )
    parser.add_argument("--limit", type=int, help="process only the first N UKO")
    parser.add_argument("--provider", choices=PROVIDERS, default="ollama")
    parser.add_argument("--no-fallback", action="store_true", help="fail instead of using the template")
    parser.add_argument("--output", type=Path, default=ML_ROOT / "reports" / "llm_summaries.json")
    parser.add_argument("--post", help="backend ingest URL, e.g. http://localhost:3000/api/ingest/runs")
    parser.add_argument(
        "--input-hash",
        help="sha256 of the inputs, sent with the last run when every run was accepted, so CI can skip unchanged reruns",
    )
    return parser.parse_args()


def main() -> int:
    """Builds every input, generates, writes the results and delivers them."""
    args = parse_args()
    api_key = os.environ.get("INGEST_API_KEY", "")
    if args.post and not api_key:
        print("INGEST_API_KEY is not set", file=sys.stderr)
        return 1
    try:
        client = make_client(args.provider)
    except OllamaError as error:
        print(error, file=sys.stderr)
        return 1

    profile, series = load_llm_series(args.data_dir)
    as_of = as_of_date(series, args.as_of)
    model = ClusterModel.load(args.cluster_model)
    ctx = build_context(profile, series, model, as_of, load_alerts(args.ews_alerts))
    offices = [o for o in profile.index if not args.uko or o in set(args.uko)][: args.limit]
    model_version = f"{client.name}-{PROMPT_VERSION}" if args.provider == "ollama" else client.name

    results, posted, rejected = [], 0, 0
    for index, office in enumerate(offices):
        payload = build_input(ctx, office)
        started = time.perf_counter()
        try:
            result = generate(payload, client, fallback=not args.no_fallback)
        except (OllamaError, ValueError) as error:
            print(error, file=sys.stderr)
            return 1
        note = " (template fallback)" if result.fell_back else ""
        print(f"{office}: {result.output['overall_urgency']} in {result.attempts} attempt(s), "
              f"{time.perf_counter() - started:.1f}s{note}")
        results.append({"generator": result.generator, "attempts": result.attempts, "rejected": result.errors,
                        "input": payload, "output": result.output})
        if args.post:
            version = model_version if not result.fell_back else f"{model_version}+{result.generator}"
            try:
                input_hash = args.input_hash if completes_delivery(index, len(offices), rejected) else None
                post_run(args.post, api_key, run_payload(payload, result.output, version, input_hash))
                posted += 1
            except IngestRejected as error:
                rejected += 1
                print(f"  not ingested: {error}", file=sys.stderr)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    fallbacks = sum(1 for r in results if r["generator"] != client.name)
    print(f"LLM {as_of.date()}: {len(results)} UKO with {client.name}, {fallbacks} template fallback(s), "
          f"written to {args.output}")
    if args.post:
        print(f"Posted {posted} run(s) to {args.post}, {rejected} rejected (UKO without an operational user)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
