"""Trains a LoRA adapter for the LLM summary model on ml/finetune/data (scripts/build_finetune_dataset.py).

Needs ml/requirements-finetune.txt and, for the 7B default, a CUDA GPU (--quantize-4bit for about 16-24 GB).
Check the whole pipeline first on any machine with the small model, e.g.:
    python ml/scripts/train_lora.py --base-model Qwen/Qwen2.5-0.5B-Instruct --limit 4 --max-steps 2
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from finetune.config import ADAPTER_DIR, DATA_DIR, DEFAULT_BASE_MODEL, TrainSettings


def parse_args() -> TrainSettings:
    """Reads the command line into the training settings."""
    defaults = TrainSettings()
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base-model", default=DEFAULT_BASE_MODEL, help="Hugging Face id or local folder")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="folder with train.jsonl and val.jsonl")
    parser.add_argument("--output-dir", type=Path, default=ADAPTER_DIR, help="where the adapter is saved")
    parser.add_argument("--epochs", type=float, default=defaults.epochs)
    parser.add_argument("--learning-rate", type=float, default=defaults.learning_rate)
    parser.add_argument("--batch-size", type=int, default=defaults.batch_size)
    parser.add_argument("--gradient-accumulation", type=int, default=defaults.gradient_accumulation)
    parser.add_argument("--max-length", type=int, default=defaults.max_length, help="tokens; longer are skipped")
    parser.add_argument("--lora-r", type=int, default=defaults.lora_r)
    parser.add_argument("--lora-alpha", type=int, default=defaults.lora_alpha)
    parser.add_argument("--quantize-4bit", action="store_true", help="QLoRA (CUDA GPU + bitsandbytes)")
    parser.add_argument("--no-gradient-checkpointing", action="store_true", help="faster, needs more memory")
    parser.add_argument("--limit", type=int, help="first N train / val examples only (pipeline checks)")
    parser.add_argument("--max-steps", type=int, default=-1, help="stop after N steps (pipeline checks)")
    args = parser.parse_args()
    return TrainSettings(
        base_model=args.base_model,
        data_dir=args.data_dir,
        output_dir=args.output_dir,
        epochs=args.epochs,
        learning_rate=args.learning_rate,
        batch_size=args.batch_size,
        gradient_accumulation=args.gradient_accumulation,
        max_length=args.max_length,
        lora_r=args.lora_r,
        lora_alpha=args.lora_alpha,
        quantize_4bit=args.quantize_4bit,
        gradient_checkpointing=not args.no_gradient_checkpointing,
        limit=args.limit,
        max_steps=args.max_steps,
    )


def main() -> int:
    settings = parse_args()
    if not (settings.data_dir / "train.jsonl").exists():
        print(f"{settings.data_dir / 'train.jsonl'} not found; run scripts/build_finetune_dataset.py first",
              file=sys.stderr)
        return 1
    from finetune.train import train  # PyTorch is imported only now, after the arguments are checked

    meta = train(settings)
    data = meta["data"]
    print(json.dumps({key: meta[key] for key in ("device", "parameters", "train_loss", "eval_loss", "steps",
                                                 "seconds")}, indent=1))
    print(f"train: {data['train']['kept']} examples ({data['train']['skipped_too_long']} too long), "
          f"val: {data['val']['kept']}; adapter saved to {settings.output_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
