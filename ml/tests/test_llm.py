"""Unit tests for the LLM summary pipeline (no model needed). Run from the repo root:
python -m unittest discover -s ml/tests"""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import sklearn  # noqa: F401
except ImportError:
    raise unittest.SkipTest("LLM tests need ml/requirements-llm.txt")

from clustering.model import ClusterModel  # noqa: E402
from llm.clients import OllamaClient, OllamaError, TemplateClient, template_output  # noqa: E402
from llm.config import METRIC_BY_KEY, OllamaSettings  # noqa: E402
from llm.formatting import numbers_in, percent, points, relative, rupiah  # noqa: E402
from llm.generate import generate  # noqa: E402
from llm.ingest import completes_delivery, run_payload  # noqa: E402
from llm.inputs import build_context, build_input, llm_view, trend  # noqa: E402
from llm.metrics import load_llm_series  # noqa: E402
from llm.schema import model_schema, normalise, read_answer, to_model, validate  # noqa: E402


class FormattingTest(unittest.TestCase):
    def test_indonesian_number_formats(self):
        self.assertEqual(percent(0.042), "4,2%")
        self.assertEqual(points(0.006), "+0,6 pp")
        self.assertEqual(points(-0.0004), "0,0 pp")  # rounds to zero: no sign
        self.assertEqual(relative(-0.052), "−5,2%")
        self.assertEqual(rupiah(1.234e12), "Rp1,23 T")
        self.assertEqual(rupiah(5.12e11), "Rp512,0 M")

    def test_numbers_glued_to_words_are_not_counted(self):
        self.assertEqual(numbers_in("Kol-2 naik ke-2, NPL 4,2% (Rp1,23 T) +0,6 pp"), {"4,2", "1,23", "0,6"})


class TrendTest(unittest.TestCase):
    def test_trend_follows_the_good_direction(self):
        npl, dpk = METRIC_BY_KEY["npl_ratio"], METRIC_BY_KEY["dpk"]
        self.assertEqual(trend(npl, 0.004), "worsening")
        self.assertEqual(trend(npl, -0.004), "improving")
        self.assertEqual(trend(npl, 0.0005), "stable")
        self.assertEqual(trend(dpk, 0.05), "improving")
        self.assertEqual(trend(dpk, None), "stable")


class ScriptedClient:
    """Returns the given answers in turn and records the messages it was sent."""

    name = "scripted"

    def __init__(self, answers):
        self.answers = list(answers)
        self.sent = []

    def chat(self, messages, schema, payload):
        self.sent.append(messages)
        return self.answers.pop(0)


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        profile, series = load_llm_series(ML_ROOT / "data")
        model = ClusterModel.load(ML_ROOT / "models" / "anomaly_clustering.json")
        as_of = series["dpk"].index[-1]
        alerts = [
            {"ukoCode": "1094", "metric": "npl", "rule": "drift", "severity": "critical", "detectedOn": "2026-10-12",
             "lastSeenOn": str(as_of.date()), "isActive": True, "title": "NPL naik"},
        ]
        cls.ctx = build_context(profile, series, model, as_of, alerts)
        cls.profile = profile
        cls.payloads = {office: build_input(cls.ctx, office) for office in profile.index}
        cls.payload = cls.payloads[1094]

    def valid_output(self) -> dict:
        return template_output(self.payload)

    def test_template_output_is_valid_for_every_uko(self):
        for office, payload in self.payloads.items():
            self.assertEqual(validate(template_output(payload), payload), [], office)

    def test_input_has_the_contract_fields_and_display_strings(self):
        metric = self.payload["metrics"][0]
        self.assertTrue({"key", "group", "direction", "value", "mom_change", "ytd_change", "cluster_median"} <= set(metric))
        self.assertEqual(self.payload["cluster"]["id"], int(self.ctx.cluster_id[1094]))
        self.assertTrue(all(isinstance(m["display"]["value"], str) for m in self.payload["metrics"]))
        view = llm_view(self.payload)["metrics"]
        self.assertNotIn("value", view[0])  # the model only sees display strings
        limits = {m["key"]: m["batas_ews"] for m in view}
        self.assertEqual((limits["npl_ratio"], limits["bopo"]), ("3,5% (warning), 5,0% (critical)", "tidak ada"))

    def test_the_model_writes_each_metric_once_and_code_fills_the_rest(self):
        schema = model_schema(self.payload)["properties"]["metrics"]
        self.assertEqual(schema["required"], [m["key"] for m in self.payload["metrics"]])
        output, errors = read_answer(to_model(self.valid_output()), self.payload)
        self.assertEqual((output, errors), (self.valid_output(), []))
        answer = to_model(self.valid_output())
        del answer["metrics"]["bopo"]
        self.assertTrue(any("bopo" in e and "wajib" in e for e in read_answer(answer, self.payload)[1]))

    def test_ews_alerts_raise_the_metric_urgency(self):
        npl = next(m for m in self.payload["metrics"] if m["key"] == "npl_ratio")
        self.assertEqual(npl["urgency"], "critical")
        self.assertEqual(self.payload["ews_alerts"][0]["metric"], "npl_ratio")
        self.assertEqual(self.payload["overall_urgency"], "critical")

    def test_kantor_kas_has_no_lending_metrics(self):
        kantor_kas = self.profile.index[self.profile["TIPE KANTOR"] == "KANTOR KAS"][0]
        keys = {m["key"] for m in self.payloads[kantor_kas]["metrics"]}
        self.assertFalse(keys & {"kredit", "npl_ratio", "kol2_ratio", "ckpn", "coc"})

    def test_numbers_not_in_the_input_are_rejected(self):
        output = self.valid_output()
        output["summary"] = "NPL naik menjadi 9,87% bulan ini."
        self.assertTrue(any("9,87" in error for error in validate(output, self.payload)))

    def metric_and_index(self, key):
        return next((i, m) for i, m in enumerate(self.payload["metrics"]) if m["key"] == key)

    def test_wrong_comparison_with_the_median_is_rejected(self):
        i, npl = self.metric_and_index("npl_ratio")
        wrong = {"above": "di bawah", "below": "di atas", "equal": "di atas"}[npl["median_position"]]
        output = self.valid_output()
        output["metrics"][i]["insight"] = f"NPL {npl['display']['value']} {wrong} median klaster {npl['display']['cluster_median']}."
        self.assertTrue(any("median" in e and "npl_ratio" in e for e in validate(output, self.payload)))

    def test_a_median_is_not_a_limit(self):
        i, bopo = self.metric_and_index("bopo")
        output = self.valid_output()
        output["metrics"][i]["insight"] = f"BOPO {bopo['display']['value']} di atas batas {bopo['display']['cluster_median']}."
        self.assertTrue(any("bukan batas EWS" in e and "hapus kata 'batas'" in e for e in validate(output, self.payload)))

    def test_changes_must_be_the_metrics_own_with_its_unit(self):
        i, cir = self.metric_and_index("cir")
        number = cir["display"]["ytd_change"].replace(" pp", "")
        output = self.valid_output()
        output["metrics"][i]["insight"] = f"CIR {cir['display']['value']} berubah {number}% YTD."  # % instead of pp
        self.assertTrue(any("YTD" in e and "cir" in e for e in validate(output, self.payload)))
        output["metrics"][i]["insight"] = f"CIR {cir['display']['value']} berubah {cir['display']['ytd_change']} YTD."
        self.assertEqual(validate(output, self.payload), [])

    def test_alerts_and_trend_words_must_match_the_input(self):
        i, bopo = self.metric_and_index("bopo")  # no EWS alert for BOPO in this input
        wrong = next(word for word, trend in (("membaik", "improving"), ("memburuk", "worsening")) if trend != bopo["trend"])
        output = self.valid_output()
        output["metrics"][i]["insight"] = f"BOPO {bopo['display']['value']} {wrong}, ada alert EWS."
        errors = " ".join(validate(output, self.payload))
        self.assertIn("tidak punya alert", errors)
        self.assertIn(f"tertulis '{wrong}'", errors)

    def test_shape_errors_are_reported(self):
        output = self.valid_output()
        output["metrics"] = output["metrics"][1:]
        output["extra"] = 1
        output["recommendations"][0]["priority"] = 3
        errors = " ".join(validate(output, self.payload))
        self.assertIn("jumlah item", errors)
        self.assertIn("field tidak dikenal", errors)

    def test_duplicate_priorities_are_rejected(self):
        output = self.valid_output()
        for rec in output["recommendations"]:
            rec["priority"] = 1
        self.assertTrue(any("priority" in error for error in validate(output, self.payload)))

    def test_normalise_restores_the_computed_urgency_and_trend(self):
        output = self.valid_output()
        for metric in output["metrics"]:
            metric["urgency"], metric["trend"] = "info", "stable"
        output["overall_urgency"] = "info"
        fixed = normalise(output, self.payload)
        self.assertEqual([m["urgency"] for m in fixed["metrics"]], [m["urgency"] for m in self.payload["metrics"]])
        self.assertEqual(fixed["overall_urgency"], self.payload["overall_urgency"])

    def test_retry_sends_the_errors_back_then_accepts(self):
        bad = copy.deepcopy(self.valid_output())
        bad["summary"] = "Angka 123,45 karangan."
        client = ScriptedClient(["bukan json", json.dumps(to_model(bad)), json.dumps(to_model(self.valid_output()))])
        result = generate(self.payload, client)
        self.assertEqual((result.generator, result.attempts), ("scripted", 3))
        self.assertIn("123,45", client.sent[2][-1]["content"])
        self.assertIn("JSON tidak valid", result.errors[0][0])

    def test_falls_back_to_the_template_after_every_attempt_fails(self):
        result = generate(self.payload, ScriptedClient(["{}"] * 3))
        self.assertTrue(result.fell_back)
        self.assertEqual(validate(result.output, self.payload), [])
        with self.assertRaises(ValueError):
            generate(self.payload, ScriptedClient(["{}"] * 3), fallback=False)

    def test_run_payload_matches_the_ingest_contract(self):
        output = generate(self.payload, TemplateClient()).output
        body = run_payload(self.payload, output, "template-p1")
        self.assertEqual(body["ukoCode"], "1094")
        self.assertEqual((body["periodStart"], body["periodEnd"]), ("2026-10-01", "2026-10-31"))
        recs = body["clusters"][0]["recommendations"]
        self.assertEqual([r["baseScore"] for r in recs], list(range(5, 5 - len(recs), -1)))
        self.assertTrue(all(r["title"] and r["body"] for r in recs))
        self.assertNotIn("userId", body)
        self.assertNotIn("inputHash", body)
        self.assertEqual(run_payload(self.payload, output, "template-p1", "f" * 64)["inputHash"], "f" * 64)

    def test_only_the_last_run_of_a_clean_delivery_carries_the_hash(self):
        self.assertEqual([completes_delivery(i, 3, 0) for i in range(3)], [False, False, True])
        self.assertFalse(completes_delivery(2, 3, 1))  # an earlier UKO was rejected
        self.assertTrue(completes_delivery(0, 1, 0))

    def test_ollama_timeout_comes_from_the_environment_and_fails_cleanly(self):
        with mock.patch.dict("os.environ", {"OLLAMA_TIMEOUT_SECONDS": "900"}):
            client = OllamaClient(OllamaSettings.from_env())
        self.assertEqual(client.timeout, 900)
        with mock.patch("urllib.request.urlopen", side_effect=TimeoutError("timed out")):
            with self.assertRaisesRegex(OllamaError, "OLLAMA_TIMEOUT_SECONDS"):
                client.chat([], {}, {})

    def test_ollama_request_uses_the_schema_as_format(self):
        client = OllamaClient(OllamaSettings("http://ollama:11434", "qwen2.5:7b-instruct"))
        response = mock.MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({"message": {"content": "{}"}}).encode()
        schema = model_schema(self.payload)
        with mock.patch("urllib.request.urlopen", return_value=response) as urlopen:
            self.assertEqual(client.chat([{"role": "user", "content": "x"}], schema, self.payload), "{}")
        request = urlopen.call_args[0][0]
        body = json.loads(request.data)
        self.assertEqual(request.full_url, "http://ollama:11434/api/chat")
        self.assertEqual((body["model"], body["format"], body["stream"]), ("qwen2.5:7b-instruct", schema, False))


if __name__ == "__main__":
    unittest.main()
