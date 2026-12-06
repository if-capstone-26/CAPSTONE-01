"""Continuity: what the EWS, the LLM input and the rerun decision do when one new day of data arrives, on a normal
day and on a volatile one. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import arch  # noqa: F401
    import sklearn  # noqa: F401
    import yaml  # noqa: F401
except ImportError:
    raise unittest.SkipTest("Continuity tests need ml/requirements-llm.txt")

from clustering.model import ClusterModel  # noqa: E402
from ews.config import CRITICAL, METRICS  # noqa: E402
from ews.messages import to_payload  # noqa: E402
from ews.rules import detect  # noqa: E402
from ews.series import build_series, load_profile  # noqa: E402
from llm.ingest import run_payload  # noqa: E402
from llm.inputs import build_context, build_input  # noqa: E402
from llm.metrics import load_llm_series  # noqa: E402
from llm.signature import rerun_reason, uko_signature  # noqa: E402
from run_llm import skip_reason  # noqa: E402

DAYS = pd.bdate_range("2025-01-01", periods=300)
OFFICES = [1001, 1002]
RATIO_CENTRE = {"npl": 0.02, "kol2": 0.03, "cof": 0.02, "coc": 0.015, "cir": 0.4}
YEAR_OF_DAYS = 250
DRIFT_DAYS = 60
SHOCK = 0.94
MODEL = "test-model"


def synthetic_series(seed: int = 3) -> dict[str, pd.DataFrame]:
    """Two offices: balances on a gentle upward random walk, ratios steady well inside their limits."""
    rng = np.random.default_rng(seed)
    series = {}
    for metric in METRICS:
        if metric.code in RATIO_CENTRE:
            values = RATIO_CENTRE[metric.code] * (1 + rng.normal(0, 0.01, (len(DAYS), len(OFFICES))))
        else:
            values = 1e9 * np.exp(np.cumsum(rng.normal(0.0003, 0.002, (len(DAYS), len(OFFICES))), axis=0))
        series[metric.code] = pd.DataFrame(values, index=DAYS, columns=OFFICES)
    return series


def append_day(series: dict[str, pd.DataFrame], shocks: dict | None = None) -> dict[str, pd.DataFrame]:
    """The series plus the next business day: ratios at their 12-month centre, balances at their usual drift,
    each multiplied by shocks[(metric code, office)] where given."""
    day = series["dpk"].index[-1] + pd.offsets.BDay()
    grown = {}
    for code, frame in series.items():
        if code in RATIO_CENTRE:
            row = frame.iloc[-YEAR_OF_DAYS:].mean()
        else:
            row = frame.iloc[-1] * np.exp(np.log(frame).diff().iloc[-DRIFT_DAYS:].mean())
        for (shocked, office), factor in (shocks or {}).items():
            if shocked == code:
                row[office] *= factor
        grown[code] = pd.concat([frame, row.to_frame(day).T])
    return grown


def episode_keys(episodes) -> set[tuple]:
    """The identity of an alert: office, metric, rule and the day it was detected."""
    return {(e.office, e.metric, e.rule, e.start) for e in episodes}


def alert_keys(alerts: list[dict]) -> set[tuple]:
    """The identity of a posted alert, as the backend stores it."""
    return {(a["ukoCode"], a["metric"], a["rule"], a["detectedOn"]) for a in alerts}


class EwsNewDayTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = synthetic_series()
        cls.before, _ = detect(cls.base, with_garch=False)
        cls.day = cls.base["dpk"].index[-1] + pd.offsets.BDay()

    def test_normal_day_keeps_every_alert_and_raises_none(self):
        after, _ = detect(append_day(self.base), with_garch=False)
        self.assertEqual(episode_keys(after), episode_keys(self.before))

    def test_volatile_day_raises_a_critical_band_alert_for_that_office_only(self):
        after, _ = detect(append_day(self.base, {("dpk", 1001): SHOCK}), with_garch=False)
        self.assertLessEqual(episode_keys(self.before), episode_keys(after))
        new = episode_keys(after) - episode_keys(self.before)
        self.assertIn((1001, "dpk", "band", self.day), new)
        self.assertEqual({(office, metric) for office, metric, _, _ in new}, {(1001, "dpk")})
        band = next(e for e in after if (e.office, e.metric, e.rule, e.start) == (1001, "dpk", "band", self.day))
        self.assertEqual(band.level, CRITICAL)
        payload = to_payload(band, self.day)
        self.assertTrue(payload["isActive"])
        self.assertEqual(payload["detectedOn"], str(self.day.date()))

    def test_volatile_alert_ends_after_a_calm_day_but_keeps_its_date(self):
        shocked = append_day(self.base, {("dpk", 1001): SHOCK})
        calm = append_day(shocked)
        calm_day = calm["dpk"].index[-1]
        after, _ = detect(calm, with_garch=False)
        band = [e for e in after if (e.office, e.metric, e.rule, e.start) == (1001, "dpk", "band", self.day)]
        self.assertEqual(len(band), 1)
        payload = to_payload(band[0], calm_day)
        self.assertFalse(payload["isActive"])
        self.assertEqual(payload["detectedOn"], str(self.day.date()))
        self.assertEqual(payload["lastSeenOn"], str(self.day.date()))


def llm_input(cluster: int = 2, urgency: str = "warning", alerts: list | None = None, value: float = 1e12) -> dict:
    """A minimal LLM input with one metric."""
    return {
        "as_of": "2026-10-31",
        "cluster": {"id": cluster, "label": "Klaster", "size": 10, "urgency": "warning"},
        "metrics": [{"key": "dpk", "urgency": urgency, "value": value, "mom_change": value / 1e14}],
        "ews_alerts": alerts or [],
    }


def ews_alert(severity: str = "critical", active: bool = True, detected_on: str = "2026-10-30") -> dict:
    """One alert as it appears in the LLM input."""
    return {"metric": "dpk", "rule": "band", "severity": severity, "detected_on": detected_on, "is_active": active}


class SignatureTest(unittest.TestCase):
    def signature(self, **changes) -> str:
        return uko_signature(llm_input(**changes), MODEL)

    def test_new_numbers_with_the_same_check_results_keep_the_signature(self):
        self.assertEqual(self.signature(value=1e12), self.signature(value=1.02e12))

    def test_every_check_result_is_part_of_the_signature(self):
        base = self.signature(alerts=[ews_alert()])
        self.assertNotEqual(base, self.signature(cluster=3, alerts=[ews_alert()]))
        self.assertNotEqual(base, self.signature(urgency="critical", alerts=[ews_alert()]))
        self.assertNotEqual(base, self.signature(alerts=[ews_alert(severity="warning")]))
        self.assertNotEqual(base, self.signature())
        self.assertNotEqual(base, uko_signature(llm_input(alerts=[ews_alert()]), "other-model"))

    def test_an_ended_alert_does_not_count(self):
        self.assertEqual(self.signature(), self.signature(alerts=[ews_alert(active=False)]))

    def test_rerun_reasons(self):
        current = {"inputSignature": "a" * 64, "periodEnd": "2026-10-30"}
        self.assertEqual(rerun_reason(None, "a" * 64, "2026-10-31"), "no previous run")
        self.assertEqual(rerun_reason({"inputSignature": None, "periodEnd": None}, "a" * 64, "2026-10-31"),
                         "no previous run")
        self.assertEqual(rerun_reason(current, "a" * 64, "2026-11-02"), "new month")
        self.assertEqual(rerun_reason(current, "b" * 64, "2026-10-31"), "checks changed")
        self.assertIsNone(rerun_reason(current, "a" * 64, "2026-10-31"))

    def test_skip_needs_a_readable_backend_and_a_receiving_user(self):
        current = {"1001": {"inputSignature": "a" * 64, "periodEnd": "2026-10-30"}}
        self.assertIsNone(skip_reason(None, 1001, "a" * 64, "2026-10-31"))
        self.assertIsNotNone(skip_reason(current, 1002, "a" * 64, "2026-10-31"))
        self.assertIsNotNone(skip_reason(current, 1001, "a" * 64, "2026-10-31"))
        self.assertIsNone(skip_reason(current, 1001, "b" * 64, "2026-10-31"))

    def test_the_run_carries_its_signature_only_when_given(self):
        payload = llm_input()
        output = {"as_of": "2026-10-31", "uko_code": "1001", "summary": "S", "overall_urgency": "warning",
                  "metrics": [{"key": "dpk", "insight": "I"}],
                  "recommendations": [{"title": "T", "related_metrics": ["dpk"], "priority": 1, "urgency": "warning"}]}
        both = run_payload(payload, output, MODEL, input_hash="f" * 64, input_signature="a" * 64)
        self.assertEqual((both["inputHash"], both["inputSignature"]), ("f" * 64, "a" * 64))
        self.assertNotIn("inputSignature", run_payload(payload, output, MODEL))


class RealDataNewDayTest(unittest.TestCase):
    """Moves the run date from the second-last to the last day of ml/data, as a daily job would."""

    @classmethod
    def setUpClass(cls):
        profile = load_profile(ML_ROOT / "data")
        cls.ews_series = build_series(ML_ROOT / "data", profile.index)
        cls.profile, cls.llm_series = load_llm_series(ML_ROOT / "data")
        cls.model = ClusterModel.load(ML_ROOT / "models" / "anomaly_clustering.json")
        cls.yesterday, cls.today = cls.ews_series["dpk"].index[-2:]
        cls.alerts_y = cls.alerts_on(cls.ews_series, cls.yesterday)
        cls.alerts_t = cls.alerts_on(cls.ews_series, cls.today)
        cls.inputs_y = cls.inputs_on(cls.llm_series, cls.yesterday, cls.alerts_y)
        cls.inputs_t = cls.inputs_on(cls.llm_series, cls.today, cls.alerts_t)

    @staticmethod
    def alerts_on(series: dict[str, pd.DataFrame], as_of: pd.Timestamp) -> list[dict]:
        """The alert payloads a run on `as_of` would post."""
        episodes, _ = detect({code: frame.loc[:as_of] for code, frame in series.items()}, with_garch=False)
        return [to_payload(episode, as_of) for episode in episodes]

    @classmethod
    def inputs_on(cls, series: dict[str, pd.DataFrame], as_of: pd.Timestamp, alerts: list[dict]) -> dict[int, dict]:
        """The LLM input of every UKO on `as_of`."""
        ctx = build_context(cls.profile, series, cls.model, as_of, alerts)
        return {office: build_input(ctx, office) for office in cls.profile.index}

    @staticmethod
    def signatures(inputs: dict[int, dict]) -> dict[int, str]:
        """The rerun signature of every UKO."""
        return {office: uko_signature(payload, MODEL) for office, payload in inputs.items()}

    def test_every_alert_of_yesterday_keeps_its_identity_today(self):
        self.assertLessEqual(alert_keys(self.alerts_y), alert_keys(self.alerts_t))

    def test_alerts_new_today_are_detected_today(self):
        new = alert_keys(self.alerts_t) - alert_keys(self.alerts_y)
        self.assertEqual({detected for *_, detected in new} - {str(self.today.date())}, set())

    def test_unchanged_checks_skip_the_uko_although_its_numbers_moved(self):
        before, after = self.signatures(self.inputs_y), self.signatures(self.inputs_t)
        kept = [office for office in after if after[office] == before[office]]
        self.assertGreater(len(kept), 0)
        moved = [o for o in kept if self.inputs_t[o]["metrics"][0]["value"] != self.inputs_y[o]["metrics"][0]["value"]]
        self.assertGreater(len(moved), 0)
        current = {str(o): {"inputSignature": before[o], "periodEnd": str(self.yesterday.date())} for o in before}
        same_month = self.today.month == self.yesterday.month
        for office in kept:
            reason = skip_reason(current, office, after[office], str(self.today.date()))
            self.assertEqual(reason is not None, same_month)

    def test_a_volatile_day_reruns_the_office_it_hits(self):
        active_dpk_band = {a["ukoCode"] for a in self.alerts_t if a["metric"] == "dpk" and a["rule"] == "band"
                           and a["isActive"]}
        office = next(o for o in self.profile.index if str(o) not in active_dpk_band)
        ews_series = {code: frame.copy() for code, frame in self.ews_series.items()}
        llm_series = {code: frame.copy() for code, frame in self.llm_series.items()}
        ews_series["dpk"].loc[self.today, office] *= SHOCK
        llm_series["dpk"].loc[self.today, office] *= SHOCK

        alerts = self.alerts_on(ews_series, self.today)
        hit = [a for a in alerts if (a["ukoCode"], a["metric"], a["rule"]) == (str(office), "dpk", "band")
               and a["isActive"]]
        self.assertEqual([(a["detectedOn"], a["severity"]) for a in hit], [(str(self.today.date()), "critical")])

        shocked = self.signatures(self.inputs_on(llm_series, self.today, alerts))
        calm = self.signatures(self.inputs_t)
        self.assertIn(office, {o for o in shocked if shocked[o] != calm[o]})


if __name__ == "__main__":
    unittest.main()
