"""Tests for the operational playbook in the LLM input and the fine-tuning dataset (no model needed). Run from the
repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import sklearn  # noqa: F401
    import yaml  # noqa: F401
except ImportError:
    raise unittest.SkipTest("LLM fine-tuning tests need ml/requirements-llm.txt")

import pandas as pd  # noqa: E402

from clustering.model import ClusterModel  # noqa: E402
from llm.clients import TemplateClient, template_output  # noqa: E402
from llm.config import MANIFEST_PATH, MAX_CANDIDATES, PLAYBOOK_PATH  # noqa: E402
from llm.finetune import build_dataset, period_ends, split_offices, write_dataset  # noqa: E402
from llm.inputs import build_context, build_input, llm_view, recent_alerts  # noqa: E402
from llm.metrics import load_llm_series  # noqa: E402
from llm.playbook import Action, Clause, load_playbook, rank  # noqa: E402
from llm.prompt import SYSTEM  # noqa: E402
from llm.schema import read_answer, validate  # noqa: E402

GOOD_ENTRY = """
- id: {id}
  action: "{action}"
  type: monitoring
  metrics: {metrics}
  pattern: "{pattern}"
  office_types: [CABANG, KCP, UNIT]
  rationale: "Alasan."
  sources: [{{doc: {doc}, page: 1}}]
"""


def metric(key: str, urgency: str = "info", trend: str = "stable") -> dict:
    return {"key": key, "urgency": urgency, "trend": trend}


def action(id: str, metrics: tuple[str, ...], pattern: tuple[Clause, ...] = (), office_types=("CABANG", "UNIT")):
    return Action(id, f"Tindakan {id}.", "monitoring", metrics, pattern, office_types)


class PlaybookFileTest(unittest.TestCase):
    def test_the_committed_playbook_is_valid_against_the_corpus(self):
        actions = load_playbook(PLAYBOOK_PATH, MANIFEST_PATH)
        self.assertGreater(len(actions), 0)
        self.assertEqual(len({a.id for a in actions}), len(actions))

    def write(self, folder: str, **fields) -> Path:
        entry = {"id": "x", "action": "Pantau debitur.", "metrics": "[npl_ratio]", "pattern": "npl_ratio worsening",
                 "doc": "pojk-40-2019", **fields}
        path = Path(folder) / f"{fields.get('id', 'x')}-{len(fields)}.yaml"
        path.write_text(GOOD_ENTRY.format(**entry), encoding="utf-8")
        return path

    def test_invalid_entries_are_reported_with_their_problem(self):
        cases = {
            "unknown": ({"metrics": "[laba]"}, "unknown"),
            "pattern": ({"pattern": "kredit worsening"}, "is not in metrics"),
            "state": ({"pattern": "npl_ratio naik"}, "pattern state"),
            "long": ({"action": "a" * 161}, "1..160 characters"),
            "number": ({"action": "Kunjungi 25 debitur."}, "only 1-10"),
            "source": ({"doc": "buku-lain"}, "manifest"),
        }
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(len(load_playbook(self.write(folder), MANIFEST_PATH)), 1)
            for name, (fields, message) in cases.items():
                with self.subTest(name):
                    with self.assertRaises(ValueError) as caught:
                        load_playbook(self.write(folder, id=name, **fields), MANIFEST_PATH)
                    self.assertIn(message, str(caught.exception))


class MatchingTest(unittest.TestCase):
    def test_a_level_clause_also_matches_a_more_urgent_metric(self):
        warning = Clause("npl_ratio", "warning")
        self.assertTrue(warning.holds(metric("npl_ratio", "critical")))
        self.assertTrue(warning.holds(metric("npl_ratio", "warning")))
        self.assertFalse(warning.holds(metric("npl_ratio", "info")))
        self.assertTrue(Clause("npl_ratio", "worsening").holds(metric("npl_ratio", trend="worsening")))

    def test_office_type_pattern_and_main_metric_decide_the_fit(self):
        metrics = {"npl_ratio": metric("npl_ratio", "warning", "worsening"), "dpk": metric("dpk")}
        self.assertTrue(action("a", ("npl_ratio",)).fits("UNIT", metrics))
        self.assertFalse(action("a", ("npl_ratio",)).fits("KANTOR KAS", metrics))
        self.assertFalse(action("b", ("dpk",)).fits("UNIT", metrics))  # healthy main metric, no pattern
        self.assertTrue(action("c", ("dpk",), (Clause("dpk", "stable"),)).fits("UNIT", metrics))
        self.assertFalse(action("d", ("kredit",)).fits("UNIT", metrics))  # metric not in the input

    def test_rank_covers_each_problem_before_repeating_one(self):
        metrics = [metric("npl_ratio", "critical", "worsening"), metric("dpk", "warning", "worsening"),
                   metric("cir", "warning", "stable")]
        actions = (
            action("npl-1", ("npl_ratio",)),
            action("npl-2", ("npl_ratio",), (Clause("npl_ratio", "worsening"),)),
            action("cir-1", ("cir",)),
            action("dpk-1", ("dpk",)),
        )
        ranked = [a.id for a in rank(actions, "UNIT", metrics)]
        # Most urgent first, the more specific action first, a worsening metric before a stable one.
        self.assertEqual(ranked, ["npl-2", "dpk-1", "cir-1", "npl-1"])


class AlertDateTest(unittest.TestCase):
    ALERTS = [
        {"ukoCode": "1", "metric": "npl", "rule": "drift", "severity": "warning", "detectedOn": "2026-03-10",
         "lastSeenOn": "2026-05-20", "isActive": False, "title": "NPL naik"},
        {"ukoCode": "1", "metric": "npl", "rule": "band", "severity": "critical", "detectedOn": "2026-04-05",
         "lastSeenOn": "2026-04-06", "isActive": False, "title": "NPL naik"},
    ]

    def test_an_alert_ongoing_on_an_earlier_date_counts_as_active(self):
        frame = recent_alerts(self.ALERTS, pd.Timestamp("2026-03-31"))
        self.assertEqual(frame["rule"].tolist(), ["drift"])  # the band alert is detected later
        self.assertTrue(frame["isActive"].iloc[0])

    def test_an_alert_ended_within_the_recent_window_is_kept_inactive(self):
        frame = recent_alerts(self.ALERTS, pd.Timestamp("2026-06-10"))
        self.assertEqual(frame["rule"].tolist(), ["drift"])
        self.assertFalse(frame["isActive"].iloc[0])


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.profile, cls.series = load_llm_series(ML_ROOT / "data")
        cls.model = ClusterModel.load(ML_ROOT / "models" / "anomaly_clustering.json")
        cls.dates = period_ends(cls.series["dpk"].index, "month", 2)
        cls.ctx = build_context(cls.profile, cls.series, cls.model, cls.dates[0], [])

    def test_period_ends_are_the_last_data_date_of_each_period(self):
        index = self.series["dpk"].index
        months = period_ends(index, "month")
        self.assertEqual(months[0], index[-1])
        self.assertEqual(len(months), len(set((d.year, d.month) for d in index)))
        self.assertTrue(all(index[index.to_period("M") == d.to_period("M")].max() == d for d in months))
        self.assertGreater(len(period_ends(index, "week")), len(months))
        with self.assertRaises(ValueError):
            period_ends(index, "day")

    def test_offices_split_once_and_always_the_same_way(self):
        split = split_offices(self.profile.index)
        self.assertEqual(set(split), {int(o) for o in self.profile.index})
        self.assertEqual(split, split_offices(self.profile.index))
        self.assertEqual(set(split.values()), {"train", "val", "test"})

    def test_every_input_has_ranked_playbook_candidates_and_the_template_uses_them(self):
        for office in self.profile.index:
            payload = build_input(self.ctx, office)
            self.assertLessEqual(len(payload["actions"]), MAX_CANDIDATES)
            view = llm_view(payload)
            self.assertEqual([c["tindakan"] for c in view["kandidat_tindakan"]],
                             [a["action"] for a in payload["actions"]])
            output = template_output(payload)
            self.assertEqual(validate(output, payload), [], office)
            urgency = {m["key"]: m["urgency"] for m in payload["metrics"]}
            titles = {a["action"] for a in payload["actions"]}
            for rec in output["recommendations"]:
                if payload["actions"] and payload["overall_urgency"] != "info":
                    self.assertNotEqual(urgency[rec["related_metrics"][0]], "info", office)
                if titles and rec["title"] not in titles:
                    # Only when no candidate is about a flagged metric: the standard action of that metric.
                    self.assertFalse(any(urgency[a["related_metrics"][0]] != "info" for a in payload["actions"]))

    def test_examples_are_the_inference_prompt_plus_a_valid_answer(self):
        offices = list(self.profile.index[:6])
        data = build_dataset(self.profile, self.series, self.model, [], TemplateClient(), self.dates, offices)
        rows = [row for split in data.splits.values() for row in split]
        self.assertEqual(len(rows), len(offices) * len(self.dates))
        self.assertEqual(data.dates, [str(d.date()) for d in self.dates])
        for row in rows:
            system, user, assistant = row["messages"]
            self.assertEqual((system["role"], user["role"], assistant["role"]), ("system", "user", "assistant"))
            self.assertEqual(system["content"], SYSTEM)
            ctx = build_context(self.profile, self.series, self.model, pd.Timestamp(row["meta"]["as_of"]), [])
            payload = build_input(ctx, int(row["meta"]["uko_code"]))
            self.assertEqual(json.loads(user["content"]), llm_view(payload))
            output, errors = read_answer(json.loads(assistant["content"]), payload)
            self.assertEqual(errors, [])
        offices_by_split = [{r["meta"]["uko_code"] for r in split} for split in data.splits.values()]
        for i, first in enumerate(offices_by_split):
            for second in offices_by_split[i + 1:]:
                self.assertFalse(first & second)

    def test_cli_writes_the_splits_and_stats(self):
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run(
                [sys.executable, str(ML_ROOT / "scripts" / "build_finetune_dataset.py"), "--count", "1", "--limit",
                 "4", "--output-dir", folder],
                capture_output=True, text=True, encoding="utf-8", cwd=ML_ROOT,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            stats = json.loads((Path(folder) / "stats.json").read_text(encoding="utf-8"))
            lines = sum(len((Path(folder) / f"{name}.jsonl").read_text(encoding="utf-8").splitlines())
                        for name in ("train", "val", "test"))
        self.assertEqual(sum(stats["examples"].values()), 4)
        self.assertEqual(lines, 4)
        self.assertEqual((stats["generator"], stats["rejected"]), (TemplateClient.name, 0))

    def test_write_dataset_round_trips(self):
        data = build_dataset(self.profile, self.series, self.model, [], TemplateClient(), self.dates[:1],
                             list(self.profile.index[:3]))
        with tempfile.TemporaryDirectory() as folder:
            stats = write_dataset(data, Path(folder), TemplateClient.name)
            back = [json.loads(line) for name in ("train", "val", "test")
                    for line in (Path(folder) / f"{name}.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual(len(back), 3)
        self.assertEqual(stats["prompt_version"], "p4")


if __name__ == "__main__":
    unittest.main()
