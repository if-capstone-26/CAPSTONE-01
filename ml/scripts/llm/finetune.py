"""Fine-tuning dataset: chat examples (system, UKO input, validated answer) for every UKO on many position dates.

Each example is what the model will see at inference without the worked example (`build_messages(few_shot=False)`)
plus the answer it should give. Answers come from any `Client` through `generate`, so they pass the same validator
as production output: the rule-based template (default; recommendations from the playbook) or a stronger model.
Offices are split into train / val / test by UKO, so the test set holds offices the model never saw.
"""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from clustering.model import ClusterModel

from .clients import Client
from .config import PROMPT_VERSION, SEED
from .generate import generate
from .inputs import build_context, build_input, llm_view
from .playbook import Action
from .prompt import as_json, build_messages
from .schema import to_model

SPLITS = {"train": 0.8, "val": 0.1, "test": 0.1}


PERIODS = ("month", "week")


def period_ends(dates: pd.DatetimeIndex, period: str = "month", count: int | None = None) -> list[pd.Timestamp]:
    """The last data date of each month (or ISO week), newest first, at most `count` of them. Weekly dates give
    about four times more examples, but neighbouring weeks of one office are much alike."""
    if period not in PERIODS:
        raise ValueError(f"period must be one of {PERIODS}")
    keys = [dates.year, dates.month] if period == "month" else [dates.isocalendar().year, dates.isocalendar().week]
    ends = pd.Series(dates, index=dates).groupby([pd.Index(k) for k in keys]).max()
    return sorted(ends, reverse=True)[:count]


def split_offices(offices, shares: dict[str, float] = SPLITS, seed: int = SEED) -> dict[int, str]:
    """Split name per office, shuffled with a fixed seed; every split gets at least one office."""
    order = list(np.random.default_rng(seed).permutation(sorted(int(o) for o in offices)))
    names = list(shares)
    counts = [max(1, round(share * len(order))) for share in shares.values()]
    counts[0] = len(order) - sum(counts[1:])
    split, start = {}, 0
    for name, count in zip(names, counts):
        split.update({office: name for office in order[start:start + count]})
        start += count
    return split


def example(payload: dict, output: dict) -> dict:
    """One chat example: the inference prompt without the worked example, and the answer as the model writes it."""
    messages = build_messages(llm_view(payload), few_shot=False)
    messages.append({"role": "assistant", "content": as_json(to_model(output))})
    return {"messages": messages}


@dataclass
class Dataset:
    splits: dict[str, list[dict]] = field(default_factory=lambda: {name: [] for name in SPLITS})
    dates: list[str] = field(default_factory=list)
    skipped_dates: list[str] = field(default_factory=list)  # dates whose feature windows the data does not cover
    rejected: int = 0  # inputs whose every answer failed validation (only with a model, never the template)
    attempts: Counter = field(default_factory=Counter)
    recommendations: Counter = field(default_factory=Counter)

    def stats(self, generator: str) -> dict:
        lengths = [len(json.dumps(e["messages"], ensure_ascii=False)) for s in self.splits.values() for e in s]
        return {
            "generator": generator,
            "prompt_version": PROMPT_VERSION,
            "examples": {name: len(rows) for name, rows in self.splits.items()},
            "offices": {name: len({r["meta"]["uko_code"] for r in rows}) for name, rows in self.splits.items()},
            "dates": self.dates,
            "skipped_dates": self.skipped_dates,
            "rejected": self.rejected,
            "attempts": dict(sorted(self.attempts.items())),
            "max_characters": max(lengths, default=0),
            "distinct_recommendations": len(self.recommendations),
            "top_recommendations": self.recommendations.most_common(10),
        }


def build_dataset(
    profile: pd.DataFrame,
    series: dict[str, pd.DataFrame],
    model: ClusterModel,
    alerts: list[dict],
    client: Client,
    dates: list[pd.Timestamp],
    offices: list[int] | None = None,
    playbook: tuple[Action, ...] | None = None,
    progress=None,
) -> Dataset:
    """Examples for every office on every date; `progress(date, count)` is called after each date."""
    offices = list(profile.index) if offices is None else offices
    split = split_offices(profile.index)
    data = Dataset()
    for as_of in dates:
        day = str(as_of.date())
        try:
            ctx = build_context(profile, series, model, as_of, alerts, playbook)
        except ValueError:  # a feature window starts before the data
            data.skipped_dates.append(day)
            continue
        data.dates.append(day)
        for office in offices:
            payload = build_input(ctx, office)
            try:
                result = generate(payload, client, fallback=False)
            except ValueError:
                data.rejected += 1
                continue
            data.attempts[result.attempts] += 1
            data.recommendations.update(r["title"] for r in result.output["recommendations"])
            row = example(payload, result.output)
            row["meta"] = {"uko_code": payload["uko"]["code"], "as_of": day, "generator": result.generator,
                           "attempts": result.attempts, "overall_urgency": payload["overall_urgency"]}
            data.splits[split[int(office)]].append(row)
        if progress:
            progress(day, sum(len(rows) for rows in data.splits.values()))
    return data


def write_dataset(data: Dataset, folder: Path, generator: str) -> dict:
    """train.jsonl, val.jsonl, test.jsonl (one example per line) and stats.json; returns the stats."""
    folder.mkdir(parents=True, exist_ok=True)
    for name, rows in data.splits.items():
        with (folder / f"{name}.jsonl").open("w", encoding="utf-8", newline="\n") as file:
            for row in rows:
                file.write(json.dumps(row, ensure_ascii=False) + "\n")
    stats = data.stats(generator)
    (folder / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")
    return stats
