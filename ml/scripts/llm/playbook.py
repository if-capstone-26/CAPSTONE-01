"""Operational playbook (ml/playbook/actions.yaml, #108): loads and checks the actions, and picks the ones that fit
one UKO's input.

An action fits a UKO when the office type is listed, at least one of its metrics is in the input, and its
optional `pattern` holds: every clause "<metric> <state>" names a metric of the input whose `trend` is that state,
or whose `urgency` is that level (warning also matches critical). Without a pattern, an action fits only when its
first (main) metric is warning or critical, so a healthy metric never gets corrective actions.

`rank` orders the fitting actions from most to least relevant: first the best action for each main metric, so the
top three cover different problems, then the rest. Within each pass, an action ranks higher when its main metric is
more urgent, then when it is worsening (then stable), then when its pattern has more clauses (more specific), then
in file order.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import yaml

from .config import MAX_TITLE_CHARS, METRIC_BY_KEY, TRENDS, URGENCIES
from .formatting import numbers_in

OFFICE_TYPES = ("CABANG", "KCP", "UNIT", "KANTOR KAS")
ACTION_TYPES = ("monitoring", "penagihan", "review", "proses", "sdm", "eskalasi")
LEVELS = ("warning", "critical")
STATES = TRENDS + LEVELS
BADNESS = {"improving": 0, "stable": 1, "worsening": 2}
QUOTABLE = {str(n) for n in range(1, 11)}  # the only numbers an action may hold (see llm/inputs.quotable_numbers)


@dataclass(frozen=True)
class Clause:
    metric: str
    state: str  # a trend (improving / stable / worsening) or an urgency level (warning / critical)

    def holds(self, metric: dict) -> bool:
        if self.state in TRENDS:
            return metric["trend"] == self.state
        return URGENCIES.index(metric["urgency"]) >= URGENCIES.index(self.state)


@dataclass(frozen=True)
class Action:
    id: str
    action: str
    type: str
    metrics: tuple[str, ...]  # the first one is the main metric
    pattern: tuple[Clause, ...]
    office_types: tuple[str, ...]

    def fits(self, office_type: str, by_key: dict[str, dict]) -> bool:
        if office_type not in self.office_types or not any(key in by_key for key in self.metrics):
            return False
        if self.pattern:
            return all(c.metric in by_key and c.holds(by_key[c.metric]) for c in self.pattern)
        main = by_key.get(self.metrics[0])
        return main is not None and main["urgency"] != URGENCIES[0]

    def related(self, by_key: dict[str, dict]) -> list[str]:
        """The action's metrics present in the input, main metric first."""
        return [key for key in self.metrics if key in by_key]


def parse_pattern(text: str | None) -> tuple[Clause, ...]:
    if not text:
        return ()
    clauses = []
    for part in text.split("+"):
        words = part.split()
        if len(words) != 2:
            raise ValueError(f"pattern clause {part.strip()!r} must be '<metric> <state>'")
        clauses.append(Clause(*words))
    return tuple(clauses)


def problems(raw: dict, documents: set[str] | None) -> list[str]:
    """Everything wrong with one raw playbook entry."""
    found = []
    metrics = raw.get("metrics") or []
    unknown = [key for key in metrics if key not in METRIC_BY_KEY]
    if not metrics or unknown:
        found.append(f"metrics {metrics!r}: unknown {unknown}" if unknown else "metrics: empty")
    try:
        pattern = parse_pattern(raw.get("pattern"))
    except ValueError as error:
        found.append(str(error))
        pattern = ()
    for clause in pattern:
        if clause.metric not in metrics:
            found.append(f"pattern metric {clause.metric!r} is not in metrics")
        if clause.state not in STATES:
            found.append(f"pattern state {clause.state!r} is not one of {STATES}")
    if raw.get("type") not in ACTION_TYPES:
        found.append(f"type {raw.get('type')!r} is not one of {ACTION_TYPES}")
    if not raw.get("office_types") or set(raw["office_types"]) - set(OFFICE_TYPES):
        found.append(f"office_types {raw.get('office_types')!r} must be a subset of {OFFICE_TYPES}")
    text = raw.get("action") or ""
    if not text.strip() or len(text) > MAX_TITLE_CHARS:
        found.append(f"action must be 1..{MAX_TITLE_CHARS} characters (has {len(text)})")
    if numbers_in(text) - QUOTABLE:
        found.append(f"action holds numbers {sorted(numbers_in(text) - QUOTABLE)}; only 1-10 are allowed")
    if documents is not None:
        missing = [s.get("doc") for s in raw.get("sources") or [] if s.get("doc") not in documents]
        if missing or not raw.get("sources"):
            found.append(f"sources {missing or '[]'} not in ml/corpus/manifest.csv")
    return found


def manifest_ids(path: Path) -> set[str] | None:
    if not path.exists():
        return None
    with path.open(encoding="utf-8", newline="") as file:
        return {row["id"] for row in csv.DictReader(file)}


@lru_cache(maxsize=4)
def load_playbook(path: Path, manifest: Path | None = None) -> tuple[Action, ...]:
    """The playbook's actions in file order; raises ValueError listing every invalid entry."""
    raw_actions = yaml.safe_load(path.read_text(encoding="utf-8")) or []
    documents = manifest_ids(manifest) if manifest is not None else None
    errors, ids = [], set()
    for raw in raw_actions:
        name = raw.get("id", "?")
        errors += [f"{name}: {problem}" for problem in problems(raw, documents)]
        if name in ids:
            errors.append(f"{name}: duplicate id")
        ids.add(name)
    if errors:
        raise ValueError(f"{path}: invalid playbook\n- " + "\n- ".join(errors))
    return tuple(
        Action(
            id=raw["id"],
            action=raw["action"].strip(),
            type=raw["type"],
            metrics=tuple(raw["metrics"]),
            pattern=parse_pattern(raw.get("pattern")),
            office_types=tuple(raw["office_types"]),
        )
        for raw in raw_actions
    )


def flagged(action: dict, by_key: dict[str, dict]) -> bool:
    """Whether a candidate (as in the LLM input) is about a warning or critical main metric."""
    return by_key[action["related_metrics"][0]]["urgency"] != URGENCIES[0]


def rank(actions: tuple[Action, ...], office_type: str, metrics: list[dict]) -> list[Action]:
    """The actions that fit this UKO, most relevant first (see the module docstring)."""
    by_key = {m["key"]: m for m in metrics}
    fitting = [a for a in actions if a.fits(office_type, by_key)]

    def weight(action: Action) -> tuple[int, int, int]:
        main = by_key[action.related(by_key)[0]]
        return URGENCIES.index(main["urgency"]), BADNESS[main["trend"]], len(action.pattern)

    ordered = sorted(fitting, key=weight, reverse=True)  # stable: file order breaks ties
    first, rest, seen = [], [], set()
    for action in ordered:
        main = action.related(by_key)[0]
        (rest if main in seen else first).append(action)
        seen.add(main)
    return first + rest
