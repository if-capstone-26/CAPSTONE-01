"""Unit tests for the anomaly clustering. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import sklearn  # noqa: F401
except ImportError:
    raise unittest.SkipTest("Clustering tests need ml/requirements-clustering.txt")

from clustering.config import METRIC_CODES, NORMAL_LABEL, SCORE_CAP, urgency  # noqa: E402
from clustering.features import build_features, load_series  # noqa: E402
from clustering.model import ClusterModel, assignments, cluster_label, train, unique_labels  # noqa: E402
from clustering.scoring import anomaly_scores, fit_reference  # noqa: E402


def frame(**columns) -> pd.DataFrame:
    base = {code: [0.0] * len(next(iter(columns.values()))) for code in METRIC_CODES}
    base.update(columns)
    return pd.DataFrame(base)


class ScoringTest(unittest.TestCase):
    def test_scores_count_only_the_adverse_direction(self):
        features = frame(cir=[0.4, 0.48, 0.5, 0.52, 0.9], dpk=[-0.5, 0.04, 0.05, 0.06, 0.3])
        scores = anomaly_scores(features, fit_reference(features))
        self.assertEqual(scores.loc[0, "cir"], 0.0)  # low CIR is good
        self.assertGreater(scores.loc[4, "cir"], 1.0)
        self.assertGreater(scores.loc[0, "dpk"], 1.0)  # falling DPK is bad
        self.assertEqual(scores.loc[4, "dpk"], 0.0)

    def test_scores_are_capped_and_missing_values_score_zero(self):
        features = frame(coc=[0.03, 0.031, 0.029, 0.03, 0.5, np.nan])
        scores = anomaly_scores(features, fit_reference(features))
        self.assertEqual(scores.loc[4, "coc"], SCORE_CAP)
        self.assertEqual(scores.loc[5, "coc"], 0.0)

    def test_urgency_levels(self):
        self.assertEqual([urgency(v) for v in (0.5, 1.0, 2.5)], ["info", "warning", "critical"])


class LabelTest(unittest.TestCase):
    def test_label_names_the_strongest_anomalies(self):
        centroid = pd.Series({code: 0.0 for code in METRIC_CODES})
        self.assertEqual(cluster_label(centroid), NORMAL_LABEL)
        centroid[["bopo", "cir"]] = [1.5, 3.0]
        self.assertEqual(cluster_label(centroid), "CIR tinggi, BOPO tinggi")

    def test_repeated_labels_are_made_unique(self):
        labels = unique_labels(["CIR tinggi", "CIR tinggi", "Normal"], ["warning", "critical", "info"])
        self.assertEqual(labels, ["CIR tinggi (warning)", "CIR tinggi (critical)", "Normal"])


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.profile, series = load_series(ML_ROOT / "data")
        cls.as_of = series["dpk"].index[-1]
        cls.features = build_features(cls.profile, series, cls.as_of)
        cls.model, cls.assigned = train(cls.features, cls.as_of)

    def test_every_uko_gets_a_cluster(self):
        self.assertEqual(len(self.assigned), len(self.profile))
        self.assertEqual(sum(c.size for c in self.model.clusters), len(self.profile))

    def test_mildest_cluster_is_normal_and_holds_most_healthy_offices(self):
        self.assertEqual(self.model.clusters[0].label, NORMAL_LABEL)
        healthy = self.assigned[self.profile["SKENARIO"] == "sehat"]
        self.assertGreater((healthy == 0).mean(), 0.7)

    def test_expensive_funding_offices_share_a_cof_cluster(self):
        expensive = self.assigned[self.profile["SKENARIO"] == "dana_mahal"]
        cluster = self.model.clusters[expensive.mode()[0]]
        self.assertIn("cof", cluster.anomalies)

    def test_saved_model_reproduces_the_assignment(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "model.json"
            self.model.save(path)
            loaded = ClusterModel.load(path)
        pd.testing.assert_series_equal(loaded.predict(self.features), self.assigned)

    def test_assignment_rows_carry_values_and_scores(self):
        rows = assignments(self.model, self.features, self.profile)
        self.assertTrue({"cluster_label", "urgency", "value_cir", "score_cir"} <= set(rows.columns))
        kantor_kas = rows[rows["tipe"] == "KANTOR KAS"]
        self.assertTrue(kantor_kas["value_kredit"].isna().all())


if __name__ == "__main__":
    unittest.main()
