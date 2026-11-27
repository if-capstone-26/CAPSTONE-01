"""Evaluates a model on a fine-tuning split (usually test.jsonl): every example is answered again through `generate`
and judged by the production validator, and its recommendations are compared with the dataset's answer.

Inputs are rebuilt from each example's UKO and date, and must equal the stored prompt (same data, cluster model and
EWS alerts as the dataset), so the validator gets the full input. Metrics, as shares of the examples:
- valid_first_attempt: accepted on the first try
- valid: accepted within MAX_ATTEMPTS (the rest would fall back to the template in production)
- recommendations_from_playbook: recommendation titles copied from `kandidat_tindakan`
- recommendation_overlap: titles shared with the dataset's answer, over the dataset's titles
- top_recommendation_match: same priority-1 title as the dataset's answer
plus the mean attempts and seconds per example.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass, field

import pandas as pd

from clustering.model import ClusterModel

from .clients import Client
from .generate import GenerationFailed, generate
from .inputs import Context, build_context, build_input, llm_view


@dataclass
class Judged:
    uko_code: str
    as_of: str
    valid: bool
    attempts: int
    seconds: float
    from_playbook: float | None = None
    overlap: float | None = None
    top_match: bool | None = None
    errors: list[list[str]] = field(default_factory=list)


def titles(answer: dict) -> list[str]:
    return [r["title"] for r in sorted(answer["recommendations"], key=lambda r: r["priority"])]


def judge(example: dict, ctx: Context, client: Client, few_shot: bool) -> Judged:
    """Answers one example again and compares it with the dataset's answer."""
    meta = example["meta"]
    payload = build_input(ctx, int(meta["uko_code"]))
    if llm_view(payload) != json.loads(example["messages"][1]["content"]):
        raise ValueError(f"UKO {meta['uko_code']} {meta['as_of']}: the rebuilt input differs from the dataset; use "
                         "the same data, cluster model and --ews-alerts as build_finetune_dataset.py")
    started = time.perf_counter()
    try:
        result = generate(payload, client, fallback=False, few_shot=few_shot)
    except GenerationFailed as failed:  # kept with every attempt's errors, to see why the model failed
        return Judged(meta["uko_code"], meta["as_of"], False, len(failed.history), time.perf_counter() - started,
                      errors=failed.history)
    seconds = time.perf_counter() - started
    expected = titles(json.loads(example["messages"][-1]["content"]))
    got = titles(result.output)
    candidates = {a["action"] for a in payload["actions"]}
    return Judged(
        meta["uko_code"], meta["as_of"], True, result.attempts, seconds,
        from_playbook=sum(t in candidates for t in got) / len(got),
        overlap=len(set(got) & set(expected)) / len(expected),
        top_match=got[0] == expected[0],
        errors=result.errors,
    )


def evaluate(
    examples: list[dict],
    profile: pd.DataFrame,
    series: dict[str, pd.DataFrame],
    model: ClusterModel,
    alerts: list[dict],
    client: Client,
    few_shot: bool = True,
    progress=None,
) -> list[Judged]:
    """Judges every example; contexts are built once per date. `progress(done, total)` after each example."""
    contexts: dict[str, Context] = {}
    judged = []
    for example in examples:
        day = example["meta"]["as_of"]
        if day not in contexts:
            contexts[day] = build_context(profile, series, model, pd.Timestamp(day), alerts)
        judged.append(judge(example, contexts[day], client, few_shot))
        if progress:
            progress(len(judged), len(examples))
    return judged


def mean(values) -> float | None:
    values = [float(v) for v in values if v is not None]
    return round(sum(values) / len(values), 4) if values else None


def summary(judged: list[Judged], client_name: str, few_shot: bool) -> dict:
    valid = [j for j in judged if j.valid]
    return {
        "client": client_name,
        "few_shot": few_shot,
        "examples": len(judged),
        "valid_first_attempt": mean(j.valid and j.attempts == 1 for j in judged),
        "valid": mean(j.valid for j in judged),
        "mean_attempts": mean(j.attempts for j in valid),
        "recommendations_from_playbook": mean(j.from_playbook for j in valid),
        "recommendation_overlap": mean(j.overlap for j in valid),
        "top_recommendation_match": mean(j.top_match for j in valid),
        "mean_seconds": mean(j.seconds for j in judged),
    }
