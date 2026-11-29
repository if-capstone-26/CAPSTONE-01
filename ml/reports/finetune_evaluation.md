# LLM fine-tuning evaluation

Run date 2026-11-27: a LoRA adapter on Qwen 2.5 7B Instruct, trained and evaluated on one rented RTX 6000 Ada
(48 GB). The adapter, dataset and per-example results are not committed (`ml/finetune/` is ignored); they are kept
outside the repo by the team.

Data is synthetic and the dataset's answers come from the template generator (`template-p4`), so these figures
show how well the model learned the validated format and the playbook ranking, not the quality of its wording
against expert-written summaries.

## Setup

| | |
| --- | --- |
| Dataset | monthly, last 8 month-ends (2026-03-31 to 2026-10-31), split by UKO: 102 / 13 / 13 offices |
| Examples | train 816, val 104, test 104; none longer than 8 192 tokens (longest 6 531) |
| Adapter | LoRA r 16, alpha 32, dropout 0.05 on q, k, v, o, gate, up, down projections; 40.4 M trainable of 7.66 B |
| Training | 2 epochs, learning rate 2e-4, effective batch 8, bf16 without 4-bit, gradient checkpointing, seed 42 |
| Steps / time | 204 steps, 4 375 s (1 h 13 min) |
| Loss | train 0.0114; val 0.000705 after epoch 1, 0.000365 after epoch 2 |

```bash
python ml/scripts/train_lora.py
python ml/scripts/evaluate_llm.py --provider hf --ews-alerts ml/reports/ews_alerts.json
python ml/scripts/evaluate_llm.py --provider hf --ews-alerts ml/reports/ews_alerts.json \
    --adapter ml/finetune/adapter --no-few-shot
```

Both runs use the Transformers client: greedy decoding, no JSON schema, at most 3 attempts with the validator's
errors fed back. The base model gets the few-shot example as in production; the adapter gets none, as it was
trained without it.

## Test split (13 offices, 104 examples)

| Metric | Base Qwen 2.5 7B (few-shot) | + LoRA adapter (no few-shot) |
| --- | --- | --- |
| Valid on the first attempt | 35.6 % | **99.0 %** |
| Valid within 3 attempts | 90.4 % | **99.0 %** |
| Mean attempts (valid answers) | 1.70 | **1.00** |
| Recommendations from the playbook candidates | 97.5 % | **100 %** |
| Overlap with the dataset's recommendations | 70.6 % | **98.4 %** |
| Same priority-1 recommendation | 62.8 % | **100 %** |
| Seconds per example | **25.5** | 36.3 |

Attempts per example (0 = never valid, the template would answer in production):

| Attempts | 1 | 2 | 3 | 0 |
| --- | --- | --- | --- | --- |
| Base | 37 | 48 | 9 | 10 |
| Adapter | 103 | 0 | 0 | 1 |

The adapter's one failure is UKO 1098 on 2026-09-30 (all 3 attempts rejected, 123 s). The base model's failures
are spread over several offices. Neither run kept the rejected attempts' errors; `evaluation.py` now stores them
for failed examples, so the next run shows why an answer was refused.

## Reading the results

- The adapter answers in the validated format almost always on the first try, with no worked example in the
  prompt, and picks the same recommendations in the same order as the template. In production this means fewer
  retries and far fewer template fallbacks.
- The validation loss is close to zero: the model has learned the teacher's output very closely. That is what
  the dataset asks for, but it also means the wording is as plain as the template's, and the scores say little
  about inputs unlike the synthetic scenarios.
- The adapter is slower per example even though it never retries, mainly because it was evaluated unmerged (the
  LoRA weights add extra work at every projection). Merging the adapter into the base weights before serving
  removes that cost.

## Next steps

- Merge the adapter, convert it to GGUF and serve it in Ollama (`OLLAMA_MODEL`), then evaluate again with
  `--provider ollama` (the production setup with the JSON schema).
- Re-run the evaluation to record the errors of failed examples.
- Expert-written summaries, if they become available, would be needed to judge the wording itself.
