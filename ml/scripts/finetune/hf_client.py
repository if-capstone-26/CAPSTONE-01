"""A Transformers model as an llm `Client` (see llm/clients.py), optionally with a trained LoRA adapter, so the
evaluation can compare the base model and the fine-tuned one on the same inputs and validator. Decoding is greedy
and not schema-constrained (Ollama's `format` is not available here): a malformed answer simply fails validation
and counts against the model."""

from __future__ import annotations

from pathlib import Path

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MAX_NEW_TOKENS = 2048  # the longest answer of the dataset is well under 1 500 tokens


class TransformersClient:
    def __init__(self, base_model: str, adapter: Path | None = None, max_new_tokens: int = MAX_NEW_TOKENS):
        kwargs = {"torch_dtype": torch.bfloat16, "device_map": "auto"} if torch.cuda.is_available() else {}
        self.tokenizer = AutoTokenizer.from_pretrained(str(adapter) if adapter else base_model)
        model = AutoModelForCausalLM.from_pretrained(base_model, **kwargs)
        if adapter is not None:
            from peft import PeftModel

            model = PeftModel.from_pretrained(model, str(adapter))
        self.model = model.eval()
        self.max_new_tokens = max_new_tokens
        self.name = f"hf-{Path(base_model).name}" + (f"+{Path(adapter).name}" if adapter else "")

    @torch.no_grad()
    def chat(self, messages: list[dict], schema: dict, payload: dict) -> str:
        ids = self.tokenizer.apply_chat_template(messages, add_generation_prompt=True, return_tensors="pt")
        ids = ids.to(self.model.device)
        out = self.model.generate(
            ids,
            attention_mask=torch.ones_like(ids),
            max_new_tokens=self.max_new_tokens,
            do_sample=False,
            temperature=None,  # unset the model's sampling defaults (generation_config.json), unused when greedy
            top_p=None,
            top_k=None,
            pad_token_id=self.tokenizer.pad_token_id or self.tokenizer.eos_token_id,
        )
        return self.tokenizer.decode(out[0, ids.shape[1]:], skip_special_tokens=True)
