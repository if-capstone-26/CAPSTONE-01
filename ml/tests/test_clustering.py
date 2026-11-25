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

from clustering.config import (  # noqa: E402
    LENDING_CODES,
    METRIC_CODES,
    NORMAL_LABEL,
    SCENARIO_COLUMN,
    SCORE_CAP,
    urgency,
)
from clustering.evaluate import agreement, crosstab, scenario_labels  # noqa: E402
from clustering.features import (  # noqa: E402
    balance_growth,
    build_features,
    check_daily,
    cost_change,
    first_dates,
    latest_date,
    load_series,
    log_change,
    ratio,
)
from clustering.model import (  # noqa: E402
    NORMAL_ID,
    ClusterModel,
    ClusterProfile,
    assignments,
    build_clusters,
    cluster_label,
    group_centers,
    train,
    unique_labels,
)
from clustering.report import write_report  # noqa: E402
from clustering.scoring import anomaly_scores, fit_reference  # noqa: E402


def frame(**columns) -> pd.DataFrame:
    base = {code: [0.0] * len(next(iter(columns.values()))) for code in METRIC_CODES}
    base.update(columns)
    return pd.DataFrame(base)


class ValueTest(unittest.TestCase):
    def test_denominator_at_or_below_zero_is_infinitely_bad(self):
        result = ratio(pd.Series([1.0, 1.0, 1.0, np.nan]), pd.Series([2.0, 0.0, -3.0, 1.0]))
        self.assertEqual(result.tolist()[:3], [0.5, np.inf, np.inf])
        self.assertTrue(np.isnan(result[3]))

    def test_balance_falling_to_zero_is_minus_infinity(self):
        result = log_change(pd.Series([100.0, 0.0, 50.0]), pd.Series([100.0, 80.0, 0.0]))
        self.assertEqual(result[0], 0.0)
        self.assertEqual(result[1], -np.inf)
        self.assertTrue(np.isnan(result[2]))  # no positive baseline: nothing to compare with


    def test_provisions_turning_positive_from_a_non_positive_baseline_are_infinitely_bad(self):
        result = cost_change(pd.Series([5.0, 5.0, -1.0, 4.0]), pd.Series([0.0, -2.0, 0.0, 2.0]))
        self.assertEqual(result.tolist()[:3], [np.inf, np.inf, 0.0])
        self.assertAlmostEqual(result[3], np.log(2.0))

    def test_balance_at_zero_on_the_position_date_is_minus_infinity(self):
        result = balance_growth(pd.Series([60.0, 60.0]), pd.Series([0.0, 50.0]), pd.Series([100.0, 100.0]))
        self.assertEqual(result[0], -np.inf)
        self.assertAlmostEqual(result[1], np.log(0.6))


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

    def test_infinite_values_score_the_cap_only_when_adverse(self):
        features = frame(
            cir=[0.5, 0.48, 0.52, np.inf, 0.5],
            dpk=[0.05, 0.04, 0.06, -np.inf, np.inf],
            kredit=[0.05, 0.04, 0.06, -np.inf, np.inf],
        )
        reference = fit_reference(features)
        self.assertTrue(all(np.isfinite(v["median"]) and np.isfinite(v["scale"]) for v in reference.values()))
        scores = anomaly_scores(features, reference)
        self.assertEqual(scores.loc[3, ["cir", "dpk", "kredit"]].tolist(), [SCORE_CAP] * 3)
        self.assertEqual(scores.loc[4, ["dpk", "kredit"]].tolist(), [0.0, 0.0])

    def test_urgency_levels(self):
        self.assertEqual([urgency(v) for v in (0.5, 1.0, 2.5)], ["info", "warning", "critical"])


class LabelTest(unittest.TestCase):
    def test_label_names_the_strongest_anomalies(self):
        centroid = pd.Series({code: 0.0 for code in METRIC_CODES})
        self.assertEqual(cluster_label(centroid), NORMAL_LABEL)
        centroid[["bopo", "cir"]] = [1.5, 3.0]
        self.assertEqual(cluster_label(centroid), "CIR tinggi, BOPO tinggi")

    def test_repeated_labels_are_made_unique(self):
        labels = unique_labels(["CIR tinggi", "CIR tinggi"], ["warning", "critical"])
        self.assertEqual(labels, ["CIR tinggi (warning)", "CIR tinggi (critical)"])

    def test_anomaly_free_centres_merge_into_one_normal_cluster(self):
        centers = pd.DataFrame(0.2, index=range(3), columns=list(METRIC_CODES))
        centers.loc[1, "cof"] = 0.6
        centers.loc[2, "cir"] = 3.0
        clusters = build_clusters(group_centers(centers))
        self.assertEqual([c.label for c in clusters], [NORMAL_LABEL, "CIR tinggi"])
        self.assertEqual(len(clusters[0].centers), 2)

    def test_normal_cluster_exists_even_without_an_anomaly_free_centre(self):
        centers = pd.DataFrame(0.0, index=range(2), columns=list(METRIC_CODES))
        centers.loc[0, "cir"] = 3.0
        centers.loc[1, "dpk"] = 2.0
        clusters = build_clusters(group_centers(centers))
        self.assertEqual(clusters[0].label, NORMAL_LABEL)
        self.assertEqual(list(clusters[0].centers[0].values()), [0.0] * len(METRIC_CODES))


class ScenarioLabelTest(unittest.TestCase):
    """SKENARIO is optional ground truth (#102): missing, blank or partly blank columns."""

    def test_missing_or_blank_column_gives_none(self):
        self.assertIsNone(scenario_labels(pd.DataFrame({"x": [1, 2]})))
        self.assertIsNone(scenario_labels(pd.DataFrame({SCENARIO_COLUMN: [None, float("nan")]})))
        self.assertIsNone(scenario_labels(pd.DataFrame({SCENARIO_COLUMN: ["", "  "]})))

    def test_partly_blank_column_keeps_only_the_offices_with_a_scenario(self):
        profile = pd.DataFrame({SCENARIO_COLUMN: ["sehat", None, " dana_mahal ", ""]}, index=[11, 12, 13, 14])
        self.assertEqual(scenario_labels(profile).to_dict(), {11: "sehat", 13: "dana_mahal"})

    def test_agreement_and_crosstab_use_only_the_offices_with_a_scenario(self):
        scenario = pd.Series({11: "sehat", 13: "dana_mahal"})
        cluster_id = pd.Series({11: 0, 12: 1, 13: 1, 14: 2})
        self.assertEqual(agreement(scenario, cluster_id), {"ari": 1.0, "nmi": 1.0})
        self.assertEqual(int(crosstab(scenario, cluster_id).to_numpy().sum()), 2)


def hand_made_model(centres: dict[str, dict[str, float]]) -> ClusterModel:
    """Model with a Normal cluster plus one anomaly cluster per label; every reference is median 0, scale 1, so an
    office's score is its feature value (negated for metrics where higher is better)."""
    def profile(cluster_id: int, label: str, centre: dict[str, float]) -> ClusterProfile:
        full = {code: centre.get(code, 0.0) for code in METRIC_CODES}
        anomalies = [code for code, score in centre.items() if score > 0]
        return ClusterProfile(cluster_id, label, urgency(max(full.values())), 1, anomalies, [full], full, {})

    clusters = [profile(NORMAL_ID, NORMAL_LABEL, {})]
    clusters += [profile(i, label, centre) for i, (label, centre) in enumerate(centres.items(), start=1)]
    return ClusterModel("test", "2026-01-31", len(clusters), "--k", list(METRIC_CODES),
                        {code: {"median": 0.0, "scale": 1.0} for code in METRIC_CODES}, clusters, [])


class CriticalClusterTest(unittest.TestCase):
    """Fallback of `critical_cluster` (#101) on a model with no cluster for Kredit, which ml/data never produces."""

    def setUp(self):
        self.model = hand_made_model({"CoF tinggi": {"cof": 1.5}, "DPK turun": {"dpk": 5.0}})
        # Scores of three offices; DPK and Kredit are features where higher is better, so they are negated.
        self.features = frame(kredit=[-2.5, -4.0, 0.0], dpk=[0.0, -2.0, 0.0])

    def test_offices_nearest_to_normal_are_the_ones_moved(self):
        centres, ids = self.model.center_table()
        scores = self.model.scores(self.features).to_numpy()
        nearest = ids[np.linalg.norm(scores[:, None, :] - centres[None, :, :], axis=2).argmin(axis=1)]
        self.assertEqual(nearest.tolist(), [NORMAL_ID] * 3)

    def test_critical_metric_without_a_cluster_goes_to_the_nearest_anomaly_cluster(self):
        scores = self.model.scores(self.features)
        self.assertEqual(self.model.critical_cluster(scores.loc[0]), 1)  # CoF tinggi is nearer than DPK turun
        self.assertEqual(self.model.predict(self.features).tolist()[0], 1)

    def test_next_critical_metric_with_a_cluster_wins_over_the_nearest(self):
        scores = self.model.scores(self.features)
        self.assertEqual(self.model.critical_cluster(scores.loc[1]), 2)  # Kredit unnamed, then DPK -> DPK turun
        self.assertEqual(self.model.predict(self.features).tolist(), [1, 2, NORMAL_ID])

    def test_model_without_anomaly_clusters_keeps_everyone_in_normal(self):
        model = hand_made_model({})
        self.assertEqual(model.predict(self.features).tolist(), [NORMAL_ID] * 3)


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.profile, cls.series = load_series(ML_ROOT / "data")
        cls.as_of = latest_date(cls.series)
        cls.features = build_features(cls.profile, cls.series, cls.as_of)
        cls.model, cls.assigned = train(cls.features, cls.as_of)
        cls.scenario = scenario_labels(cls.profile)  # None on data without ground truth (#102)

    def offices_in(self, scenario: str) -> pd.Series:
        """Clusters of the offices planted with `scenario`; skips the test on data without that ground truth."""
        if self.scenario is None or scenario not in set(self.scenario):
            self.skipTest(f"no {SCENARIO_COLUMN} = {scenario} offices in ml/data")
        return self.assigned[self.scenario.reindex(self.assigned.index) == scenario]

    def modified(self, name: str, office: int, start: pd.Timestamp, value: float) -> dict[str, pd.DataFrame]:
        series = {key: frame.copy() for key, frame in self.series.items()}
        series[name].loc[start:, office] = value
        return series

    def lending_office(self) -> int:
        return int(self.profile.index[self.profile["TIPE KANTOR"] == "KCP"][0])

    def test_every_uko_gets_a_cluster_and_json_sizes_match_the_assignment(self):
        self.assertEqual(len(self.assigned), len(self.profile))
        counts = self.assigned.value_counts()
        self.assertEqual({c.id: c.size for c in self.model.clusters}, {i: int(counts.get(i, 0)) for i in counts.index})
        rows = assignments(self.model, self.features, self.profile)
        pd.testing.assert_series_equal(rows["cluster_id"], self.assigned)

    def test_one_normal_cluster_holds_most_healthy_offices(self):
        labels = [c.label for c in self.model.clusters]
        self.assertEqual(labels.count(NORMAL_LABEL), 1)
        self.assertEqual(self.model.clusters[0].label, NORMAL_LABEL)
        healthy = self.offices_in("sehat")
        self.assertGreater((healthy == 0).mean(), 0.7)

    def test_expensive_funding_offices_share_a_cof_cluster(self):
        expensive = self.offices_in("dana_mahal")
        cluster = self.model.clusters[expensive.mode()[0]]
        self.assertIn("cof", cluster.anomalies)

    def test_saved_model_reproduces_the_assignment(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "model.json"
            self.model.save(path)
            loaded = ClusterModel.load(path)
        pd.testing.assert_series_equal(loaded.predict(self.features), self.assigned)

    def test_non_lending_offices_have_no_lending_metrics(self):
        kantor_kas = self.profile["TIPE KANTOR"] == "KANTOR KAS"
        self.assertTrue(self.features.loc[kantor_kas, list(LENDING_CODES)].isna().all().all())
        rows = assignments(self.model, self.features, self.profile)
        self.assertTrue({"cluster_label", "urgency", "value_cir", "score_cir"} <= set(rows.columns))

    def test_loans_falling_to_zero_score_the_cap(self):
        office = self.lending_office()
        series = self.modified("kredit", office, self.as_of - pd.Timedelta(days=40), 0.0)
        features = build_features(self.profile, series, self.as_of)
        self.assertEqual(features.loc[office, "kredit"], -np.inf)
        self.assertEqual(self.model.scores(features).loc[office, "kredit"], SCORE_CAP)

    def test_loans_falling_to_zero_inside_the_window_score_the_cap(self):
        office = self.lending_office()
        series = self.modified("kredit", office, self.as_of - pd.Timedelta(days=4), 0.0)
        features = build_features(self.profile, series, self.as_of)
        self.assertEqual(features.loc[office, "kredit"], -np.inf)
        self.assertEqual(self.model.scores(features).loc[office, "kredit"], SCORE_CAP)

    def test_provisions_after_a_zero_baseline_score_the_cap_on_ckpn(self):
        office = self.lending_office()
        recent_start = self.as_of - pd.Timedelta(days=89)
        series = self.modified("provisions", office, self.series["provisions"].index[0], 0.0)
        series["provisions"].loc[recent_start:, office] = self.series["provisions"].loc[recent_start:, office]
        features = build_features(self.profile, series, self.as_of)
        self.assertEqual(features.loc[office, "ckpn"], np.inf)
        self.assertEqual(self.model.scores(features).loc[office, "ckpn"], SCORE_CAP)

    def test_negative_operating_income_scores_the_cap_on_bopo(self):
        office = self.lending_office()
        series = self.modified("operating_income", office, self.as_of - pd.Timedelta(days=60), -1e10)
        features = build_features(self.profile, series, self.as_of)
        self.assertEqual(features.loc[office, "bopo"], np.inf)
        self.assertEqual(self.model.scores(features).loc[office, "bopo"], SCORE_CAP)

    def test_only_offices_opened_after_a_window_start_lose_that_metric(self):
        office = self.lending_office()
        first = first_dates(self.as_of)
        profile = self.profile.copy()
        profile.loc[office, "TANGGAL_BUKA"] = str((first["dpk"] - pd.Timedelta(days=1)).date())
        self.assertFalse(build_features(profile, self.series, self.as_of).loc[office, ["dpk", "kredit"]].isna().any())
        profile.loc[office, "TANGGAL_BUKA"] = str((first["dpk"] + pd.Timedelta(days=1)).date())
        features = build_features(profile, self.series, self.as_of)
        self.assertTrue(features.loc[office, ["dpk", "kredit"]].isna().all())
        self.assertFalse(features.loc[office, ["cir", "ckpn"]].isna().any())

    def test_windows_are_cut_by_date(self):
        series = dict(self.series)
        series["operating_income"] = series["operating_income"].iloc[200:]
        features = build_features(self.profile, series, self.as_of)
        pd.testing.assert_series_equal(features["bopo"], self.features["bopo"])
        series["operating_income"] = self.series["operating_income"].iloc[:-5]
        with self.assertRaises(ValueError):
            build_features(self.profile, series, self.as_of)
        with self.assertRaises(ValueError):
            check_daily("dpk", self.series["dpk"].drop(self.series["dpk"].index[10]))

    def test_given_k_fits_only_that_k_and_reports(self):
        model, assigned = train(self.features, self.as_of, k=3)
        self.assertEqual([row["k"] for row in model.k_selection], [3])
        with tempfile.TemporaryDirectory() as folder:
            rows = assignments(model, self.features, self.profile)
            write_report(Path(folder) / "report.md", model, rows, scenario_labels(self.profile))
        with self.assertRaises(ValueError):
            train(self.features, self.as_of, k=len(self.features))


if __name__ == "__main__":
    unittest.main()
