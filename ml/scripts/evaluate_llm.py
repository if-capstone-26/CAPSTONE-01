"""Evaluates a model on a fine-tuning split (default test.jsonl, UKO never seen in training) with the production
validator and against the dataset's recommendations (see llm/evaluation.py), and writes the summary and every
judged example as JSON.

    python ml/scripts/evaluate_llm.py --provider template                      # the teacher: the upper bound
    python ml/scripts/evaluate_llm.py --provider ollama                        # base Qwen, few-shot prompt
    python ml/scripts/evaluate_llm.py --provider hf --base-model Qwen/Qwen2.5-7B-Instruct \\
        --adapter ml/finetune/adapter --no-few-shot                            # fine-tuned (needs requirements-finetune)

Use the same --ews-alerts as build_finetune_dataset.py, so the rebuilt inputs equal the stored prompts.
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict
from pathlib import Path

from clustering.model import ClusterModel
from llm.clients import OllamaError, make_client
from llm.evaluation import evaluate, summary
from llm.inputs import load_alerts
from llm.metrics import load_llm_series

ML_ROOT = Path(__file__).resolve().parents[1]
FINETUNE = ML_ROOT / "finetune"


def parse_args() -> argparse.Namespace:
    """Reads the command line."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--provider", choices=("template", "ollama", "hf"), default="template")
    parser.add_argument("--base-model", default="Qwen/Qwen2.5-7B-Instruct", help="--provider hf only")
    parser.add_argument("--adapter", type=Path, help="LoRA adapter folder from train_lora.py (--provider hf)")
    parser.add_argument("--no-few-shot", action="store_true", help="prompt without the worked example, as trained")
    parser.add_argument("--dataset-dir", type=Path, default=FINETUNE / "data")
    parser.add_argument("--split", choices=("train", "val", "test"), default="test")
    parser.add_argument("--limit", type=int, help="first N examples only")
    parser.add_argument("--data-dir", type=Path, default=ML_ROOT / "data")
    parser.add_argument("--cluster-model", type=Path, default=ML_ROOT / "models" / "anomaly_clustering.json")
    parser.add_argument("--ews-alerts", type=Path, help="the alerts JSON the dataset was built with")
    parser.add_argument("--output", type=Path, help="default: ml/finetune/eval/<client>-<split>.json")
    return parser.parse_args()


def make_eval_client(args: argparse.Namespace):
    if args.provider != "hf":
        return make_client(args.provider)
    from finetune.hf_client import TransformersClient  # needs requirements-finetune.txt

    return TransformersClient(args.base_model, args.adapter)


def main() -> int:
    args = parse_args()
    path = args.dataset_dir / f"{args.split}.jsonl"
    if not path.exists():
        print(f"{path} not found; run scripts/build_finetune_dataset.py first", file=sys.stderr)
        return 1
    with path.open(encoding="utf-8") as file:
        examples = [json.loads(line) for line in file if line.strip()][: args.limit]
    try:
        client = make_eval_client(args)
    except OllamaError as error:
        print(error, file=sys.stderr)
        return 1
    profile, series = load_llm_series(args.data_dir)
    model = ClusterModel.load(args.cluster_model)
    few_shot = not args.no_few_shot

    def progress(done: int, total: int) -> None:
        if done % 10 == 0 or done == total:
            print(f"{done}/{total}", flush=True)

    try:
        judged = evaluate(examples, profile, series, model, load_alerts(args.ews_alerts), client, few_shot,
                          progress)
    except (OllamaError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    result = summary(judged, client.name, few_shot)
    output = args.output or FINETUNE / "eval" / f"{client.name.replace(':', '_')}-{args.split}.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"summary": result, "examples": [asdict(j) for j in judged]}, ensure_ascii=False,
                                 indent=1), encoding="utf-8")
    print(json.dumps(result, indent=1))
    print(f"written to {output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
