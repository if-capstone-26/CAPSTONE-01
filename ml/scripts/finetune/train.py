"""LoRA training: the base model (optionally in 4-bit, QLoRA), a LoRA adapter on its projections, and the
Transformers Trainer over the encoded train / val splits. Saves the adapter, the tokenizer and train_meta.json
(settings, data counts, losses) in the output folder."""

from __future__ import annotations

import json
import time

import torch
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments, set_seed

from .config import TrainSettings
from .data import Encoded, encode_all, pad_batch, read_examples


class ListDataset(torch.utils.data.Dataset):
    def __init__(self, rows: list[dict]):
        self.rows = rows

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, index: int) -> dict:
        return self.rows[index]


def collator(pad_token_id: int):
    def collate(rows: list[dict]) -> dict[str, torch.Tensor]:
        return {key: torch.tensor(value) for key, value in pad_batch(rows, pad_token_id).items()}

    return collate


def precision() -> dict[str, bool]:
    """bf16 on GPUs that support it, else fp16 on CUDA, else full precision (CPU checks)."""
    if not torch.cuda.is_available():
        return {"bf16": False, "fp16": False}
    bf16 = torch.cuda.is_bf16_supported()
    return {"bf16": bf16, "fp16": not bf16}


def load_tokenizer(name: str):
    tokenizer = AutoTokenizer.from_pretrained(name)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    return tokenizer


def load_model(settings: TrainSettings):
    """The base model with a fresh LoRA adapter; only the adapter is trained."""
    kwargs = {}
    if settings.quantize_4bit:
        from transformers import BitsAndBytesConfig

        if not torch.cuda.is_available():
            raise RuntimeError("--quantize-4bit needs a CUDA GPU (bitsandbytes)")
        kwargs["quantization_config"] = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_use_double_quant=True,
            bnb_4bit_compute_dtype=torch.bfloat16 if precision()["bf16"] else torch.float16,
        )
        kwargs["device_map"] = "auto"
    elif torch.cuda.is_available():
        kwargs["torch_dtype"] = torch.bfloat16 if precision()["bf16"] else torch.float16
        kwargs["device_map"] = "auto"
    model = AutoModelForCausalLM.from_pretrained(settings.base_model, **kwargs)
    if settings.quantize_4bit:
        model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=settings.gradient_checkpointing)
    elif settings.gradient_checkpointing:
        model.gradient_checkpointing_enable()
        model.enable_input_require_grads()
    lora = LoraConfig(
        r=settings.lora_r,
        lora_alpha=settings.lora_alpha,
        lora_dropout=settings.lora_dropout,
        target_modules=list(settings.target_modules),
        task_type="CAUSAL_LM",
    )
    return get_peft_model(model, lora)


def counts(encoded: Encoded, examples: int) -> dict:
    return {"examples": examples, "kept": len(encoded.rows), "skipped_too_long": encoded.skipped,
            "longest_tokens": encoded.longest, "answer_tokens": encoded.answer_tokens}


def train(settings: TrainSettings) -> dict:
    """Trains the adapter and returns what train_meta.json holds."""
    set_seed(settings.seed)
    tokenizer = load_tokenizer(settings.base_model)
    splits = {}
    for name in ("train", "val"):
        examples = read_examples(settings.data_dir / f"{name}.jsonl", settings.limit)
        splits[name] = (encode_all(tokenizer, examples, settings.max_length), len(examples))
    train_rows, val_rows = splits["train"][0].rows, splits["val"][0].rows
    if not train_rows:
        raise ValueError(f"no training example fits in {settings.max_length} tokens")

    model = load_model(settings)
    trainable, total = model.get_nb_trainable_parameters()
    arguments = TrainingArguments(
        output_dir=str(settings.output_dir / "checkpoints"),
        num_train_epochs=settings.epochs,
        max_steps=settings.max_steps,
        per_device_train_batch_size=settings.batch_size,
        per_device_eval_batch_size=settings.batch_size,
        gradient_accumulation_steps=settings.gradient_accumulation,
        learning_rate=settings.learning_rate,
        lr_scheduler_type="cosine",
        warmup_ratio=settings.warmup_ratio,
        logging_steps=settings.logging_steps,
        eval_strategy="epoch" if val_rows else "no",
        save_strategy="epoch",
        save_total_limit=1,
        gradient_checkpointing=False,  # already set on the model (load_model)
        report_to="none",
        seed=settings.seed,
        remove_unused_columns=False,
        **precision(),
    )
    trainer = Trainer(
        model=model,
        args=arguments,
        train_dataset=ListDataset(train_rows),
        eval_dataset=ListDataset(val_rows) if val_rows else None,
        data_collator=collator(tokenizer.pad_token_id),
    )
    started = time.perf_counter()
    result = trainer.train()
    evals = [entry for entry in trainer.state.log_history if "eval_loss" in entry]
    final_eval = evals[-1] if evals else (trainer.evaluate() if val_rows else {})  # the last epoch evaluated already
    model.save_pretrained(settings.output_dir)
    tokenizer.save_pretrained(settings.output_dir)

    meta = {
        "settings": settings.as_dict(),
        "device": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
        "parameters": {"trainable": trainable, "total": total},
        "data": {name: counts(encoded, n) for name, (encoded, n) in splits.items()},
        "train_loss": result.training_loss,
        "eval_loss": final_eval.get("eval_loss"),
        "steps": result.global_step,
        "seconds": round(time.perf_counter() - started, 1),
        "log": trainer.state.log_history,
    }
    (settings.output_dir / "train_meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    return meta
