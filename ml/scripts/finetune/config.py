"""Training settings. Defaults: Qwen 2.5 7B Instruct (the production model, see llm/config.py) with a LoRA adapter on
every attention and MLP projection; `--quantize-4bit` (QLoRA) fits it in about 16-24 GB of GPU memory."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path

ML_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct"  # Hugging Face id of the model Ollama serves as qwen2.5:7b-instruct
SMOKE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"  # same chat template, small enough to check the pipeline on a laptop
DATA_DIR = ML_ROOT / "finetune" / "data"
ADAPTER_DIR = ML_ROOT / "finetune" / "adapter"
QWEN_PROJECTIONS = ("q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj")
IGNORE_INDEX = -100  # label of the prompt tokens: no loss on what the model is given, only on its answer


@dataclass
class TrainSettings:
    base_model: str = DEFAULT_BASE_MODEL
    data_dir: Path = DATA_DIR
    output_dir: Path = ADAPTER_DIR
    epochs: float = 2.0
    learning_rate: float = 2e-4
    batch_size: int = 1
    gradient_accumulation: int = 8  # effective batch of 8 examples
    max_length: int = 8192  # tokens; longer examples are skipped (and counted), never cut
    lora_r: int = 16
    lora_alpha: int = 32
    lora_dropout: float = 0.05
    target_modules: tuple[str, ...] = field(default=QWEN_PROJECTIONS)
    quantize_4bit: bool = False  # QLoRA: base weights in 4-bit NF4 (needs a CUDA GPU and bitsandbytes)
    gradient_checkpointing: bool = True
    warmup_ratio: float = 0.03
    logging_steps: int = 10
    seed: int = 42
    limit: int | None = None  # first N train / val examples only (pipeline checks)
    max_steps: int = -1  # stop after N optimiser steps (pipeline checks); -1 = run every epoch

    def as_dict(self) -> dict:
        values = asdict(self)
        return {key: str(value) if isinstance(value, Path) else value for key, value in values.items()}
