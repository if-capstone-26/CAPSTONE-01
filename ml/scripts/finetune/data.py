"""Chat examples (train.jsonl / val.jsonl) as token ids for causal-LM training, with the loss on the answer only.

The prompt is rendered exactly as at inference (the tokenizer's chat template with the generation prompt), and the
answer tokens are what the template adds after it, so training and inference see the same text. Examples longer
than `max_length` are skipped rather than cut: cutting would drop the end of the answer (or of the input).
Only `tokenizer.apply_chat_template` and `pad_token_id` are used, so this module needs no PyTorch.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from .config import IGNORE_INDEX


def read_examples(path: Path, limit: int | None = None) -> list[dict]:
    """The examples of one JSONL split, at most `limit`."""
    with path.open(encoding="utf-8") as file:
        rows = [json.loads(line) for line in file if line.strip()]
    return rows[:limit]


def encode(tokenizer, messages: list[dict], max_length: int) -> dict | None:
    """input_ids and labels of one chat (system, user, assistant); None when it is longer than `max_length`."""
    if messages[-1]["role"] != "assistant":
        raise ValueError("the last message of a training example must be the assistant's answer")
    prompt = tokenizer.apply_chat_template(messages[:-1], add_generation_prompt=True, tokenize=True)
    full = tokenizer.apply_chat_template(messages, tokenize=True)
    if full[: len(prompt)] != prompt:
        raise ValueError("the chat template renders the prompt differently with and without the answer")
    if len(full) > max_length:
        return None
    return {"input_ids": full, "labels": [IGNORE_INDEX] * len(prompt) + full[len(prompt):]}


@dataclass
class Encoded:
    rows: list[dict]
    skipped: int  # longer than max_length
    longest: int  # tokens of the longest kept example

    @property
    def answer_tokens(self) -> int:
        return sum(sum(1 for label in row["labels"] if label != IGNORE_INDEX) for row in self.rows)


def encode_all(tokenizer, examples: list[dict], max_length: int) -> Encoded:
    rows, skipped = [], 0
    for example in examples:
        row = encode(tokenizer, example["messages"], max_length)
        if row is None:
            skipped += 1
        else:
            rows.append(row)
    return Encoded(rows, skipped, max((len(r["input_ids"]) for r in rows), default=0))


def pad_batch(rows: list[dict], pad_token_id: int) -> dict[str, list[list[int]]]:
    """Right-padded input_ids, attention_mask and labels (padding is ignored by the loss)."""
    width = max(len(row["input_ids"]) for row in rows)
    batch = {"input_ids": [], "attention_mask": [], "labels": []}
    for row in rows:
        gap = width - len(row["input_ids"])
        batch["input_ids"].append(row["input_ids"] + [pad_token_id] * gap)
        batch["attention_mask"].append([1] * len(row["input_ids"]) + [0] * gap)
        batch["labels"].append(row["labels"] + [IGNORE_INDEX] * gap)
    return batch
