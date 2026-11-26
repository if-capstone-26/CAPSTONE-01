"""Tests the clustering ingest payload. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import json
import math
import sys
import unittest
from pathlib import Path

import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import sklearn  # noqa: F401
except ImportError:
    raise unittest.SkipTest("Clustering tests need ml/requirements-clustering.txt")

from clustering.features import as_of_date, build_features, load_series  # noqa: E402
from clustering.model import ClusterModel, assignments  # noqa: E402
from post_clustering import build_payload, finite_or_none, split_anomalies  # noqa: E402

MODEL_PATH = ML_ROOT / "models" / "anomaly_clustering.json"
ASSIGNMENTS_PATH = ML_ROOT / "reports" / "clustering_assignments.csv"
URGENCIES = {"info", "warning", "critical"}


class HelpersTest(unittest.TestCase):
    def test_finite_or_none(self):
        self.assertIsNone(finite_or_none(None))
        self.assertIsNone(finite_or_none(float("nan")))
        self.assertIsNone(finite_or_none(float("inf")))
        self.assertEqual(finite_or_none(0.25), 0.25)

    def test_split_anomalies(self):
        self.assertEqual(split_anomalies("cof,bopo"), ["cof", "bopo"])
        self.assertEqual(split_anomalies(""), [])
        self.assertEqual(split_anomalies(float("nan")), [])


class PayloadTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = ClusterModel.load(MODEL_PATH)
        cls.rows = pd.read_csv(ASSIGNMENTS_PATH, index_col="kode_uker")
        cls.payload = build_payload(cls.model, cls.rows, pd.Timestamp(cls.model.as_of))

    def test_header_matches_the_model(self):
        self.assertEqual(self.payload["modelVersion"], self.model.version)
        self.assertEqual(self.payload["asOf"], self.model.as_of)
        self.assertEqual(self.payload["k"], self.model.k)
        self.assertEqual(self.payload["metrics"], self.model.metrics)

    def test_input_hash_is_sent_only_when_given(self):
        self.assertNotIn("inputHash", self.payload)
        hashed = build_payload(self.model, self.rows, pd.Timestamp(self.model.as_of), "f" * 64)
        self.assertEqual(hashed["inputHash"], "f" * 64)

    def test_is_strict_json(self):
        json.dumps(self.payload, allow_nan=False)

    def test_one_assignment_per_uko_in_a_known_cluster(self):
        ids = {c["id"] for c in self.payload["clusters"]}
        codes = [a["ukoCode"] for a in self.payload["assignments"]]
        self.assertEqual(len(codes), len(self.rows))
        self.assertEqual(len(set(codes)), len(codes))
        for assignment in self.payload["assignments"]:
            self.assertIn(assignment["clusterId"], ids)
            self.assertIn(assignment["urgency"], URGENCIES)
            self.assertGreaterEqual(assignment["distance"], 0)

    def test_metric_maps_cover_exactly_the_model_metrics(self):
        metrics = set(self.model.metrics)
        for cluster in self.payload["clusters"]:
            self.assertEqual(set(cluster["centroid"]), metrics)
            self.assertEqual(set(cluster["median"]), metrics)
            self.assertLessEqual(set(cluster["anomalies"]), metrics)
        for assignment in self.payload["assignments"]:
            self.assertEqual(set(assignment["values"]), metrics)
            self.assertEqual(set(assignment["scores"]), metrics)
            self.assertLessEqual(set(assignment["anomalies"]), metrics)
            self.assertTrue(all(math.isfinite(s) for s in assignment["scores"].values()))

    def test_missing_ratios_become_null(self):
        missing = self.rows["value_coc"].isna()
        self.assertTrue(missing.any(), "expected Kantor Kas rows without CoC")
        by_code = {a["ukoCode"]: a for a in self.payload["assignments"]}
        for code in self.rows.index[missing]:
            self.assertIsNone(by_code[str(code)]["values"]["coc"])

    def test_assignment_matches_the_csv_row(self):
        code = self.rows.index[0]
        row = self.rows.loc[code]
        first = self.payload["assignments"][0]
        self.assertEqual(first["ukoCode"], str(code))
        self.assertEqual(first["clusterId"], int(row["cluster_id"]))
        self.assertEqual(first["officeType"], row["tipe"])
        self.assertEqual(first["anomalies"], split_anomalies(row["anomalies"]))


class CommittedModelTest(unittest.TestCase):
    def test_predicting_the_data_reproduces_the_committed_assignments(self):
        model = ClusterModel.load(MODEL_PATH)
        profile, series = load_series(ML_ROOT / "data")
        as_of = as_of_date(series, model.as_of)
        rows = assignments(model, build_features(profile, series, as_of), profile)
        expected = pd.read_csv(ASSIGNMENTS_PATH, index_col="kode_uker")["cluster_id"]
        pd.testing.assert_series_equal(
            rows["cluster_id"].astype(int), expected.astype(int), check_names=False, check_index_type=False
        )


if __name__ == "__main__":
    unittest.main()
