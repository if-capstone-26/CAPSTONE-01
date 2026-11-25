"""LoRA fine-tuning of the LLM summary model on the dataset of scripts/build_finetune_dataset.py.

Needs ml/requirements-finetune.txt (PyTorch, Transformers, PEFT) and, for a 7B model, a GPU; nothing here is used
by Docker or the production jobs.

- config: training settings (defaults for Qwen 2.5 7B Instruct with LoRA)
- data: chat examples -> token ids with the loss on the answer only
- train: model + LoRA adapter, training loop, saved adapter
- hf_client: a Transformers model (optionally with the adapter) as an llm `Client`, for evaluation
"""
