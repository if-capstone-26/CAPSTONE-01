"""Validation suite for the anomaly clustering (#98): the model trained on ml/data must reproduce the committed
artifacts, satisfy its own rules, stay stable, place planted anomalies correctly and keep its agreement with the
ground-truth scenarios. Run from the repo root: python -m unittest discover -s ml/tests

test_clustering.py covers the building blocks (features, scores, labels); this file checks the trained model as a
whole, end to end through scripts/run_clustering.py.

Nothing here depends on the size or dates of ml/data: office counts, --k bounds and --as-of dates come from the
data. Only the quality gates (MIN_ARI, MIN_NMI, MIN_DETECTION_*) are tied to it: they are baselines for the
synthetic dataset of scripts/generate_datasets.py, whose planted SKENARIO column is the ground truth. On another
dataset, re-run scripts/run_clustering.py, commit its outputs and measure new baselines; without a SKENARIO column
the scenario checks are skipped.
"""

from __future__ import annotations

import csv
import functools
import json
import math
import shutil
import subprocess
import sys
import tempfile
import unittest
from dataclasses import asdict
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
    ANOMALY_CRITICAL,
    ANOMALY_WARNING,
    EXPECTED_ANOMALIES,
    K_RANGE,
    MAX_LABEL_METRICS,
    METRIC_BY_CODE,
    METRIC_CODES,
    MODEL_VERSION,
    NORMAL_LABEL,
    SCENARIO_COLUMN,
    SCORE_CAP,
    urgency,
)
from clustering.evaluate import agreement, detection, scenario_labels  # noqa: E402
from clustering.features import build_features, first_dates, latest_date, load_series  # noqa: E402
from clustering.model import ClusterModel, assignments, severity_order, train  # noqa: E402
from clustering.report import NO_SCENARIO_TEXT, partial_text, write_report  # noqa: E402
from clustering.scoring import flagged_metrics  # noqa: E402

MODEL_PATH = ML_ROOT / "models" / "anomaly_clustering.json"
ASSIGNMENTS_PATH = ML_ROOT / "reports" / "clustering_assignments.csv"
REPORT_PATH = ML_ROOT / "reports" / "clustering_evaluation.md"
RUN_SCRIPT = ML_ROOT / "scripts" / "run_clustering.py"
SCENARIO_COLUMNS = (SCENARIO_COLUMN, "DESKRIPSI_SKENARIO")  # ground truth written by the data generator

# Floats are compared with this tolerance: K-Means inertia differs in the last digits between machines.
REL_TOL = 1e-6
ABS_TOL = 1e-6

# Quality gates: baselines for the synthetic ml/data only (its SKENARIO column is planted by the generator), a
# margin below the values in reports/clustering_evaluation.md (ARI 0.338, NMI 0.478), so a change that makes the
# clustering clearly worse fails CI. They say nothing about real data; measure new ones for another dataset.
# The dataset the gates were measured on (position date, number of UKO). On any other dataset the gated tests
# skip and say so, since a baseline from one dataset is no target for another.
BASELINE_DATASET = ("2026-10-31", 128)
MIN_ARI = 0.28
MIN_NMI = 0.40
# Share of each scenario whose cluster (and whose own scores) show an expected anomaly; `sehat` = no anomaly.
# Only scenarios present in the data are checked. tumbuh_agresif is not gated: the report explains it is mostly
# fast (good) credit growth at the position date.
MIN_DETECTION_BY_CLUSTER = {
    "sehat": 0.75,  # report: 81%
    "dana_mahal": 0.75,  # 85%
    "dpk_menurun": 0.50,  # 58%
    "kredit_memburuk": 0.60,  # 80%
    "tidak_efisien": 0.90,  # 100%
}
MIN_DETECTION_BY_SCORE = {
    "dana_mahal": 0.85,  # 92%
    "dpk_menurun": 0.70,  # 79%
    "kredit_memburuk": 0.90,  # 100%
    "tidak_efisien": 0.90,  # 100%
}
# Training on the offices in another order (same k) may move a few borderline offices (K-Means++ seeding
# follows the row order); measured 99-100% over 5 shuffles, on ml/data and on reduced copies of it.
MIN_SHUFFLE_AGREEMENT = 0.95

# Planted worst case per metric: the value that scores SCORE_CAP in the adverse direction.
WORST_VALUE = {code: (-np.inf if METRIC_BY_CODE[code].higher_is_better else np.inf) for code in METRIC_CODES}


@functools.lru_cache(maxsize=1)
def dataset() -> tuple[pd.DataFrame, dict[str, pd.DataFrame], pd.Timestamp]:
    """Office profile, raw daily series and latest common date of ml/data, read once per test run."""
    profile, series = load_series(ML_ROOT / "data")
    return profile, series, latest_date(series)


def has_scenarios() -> bool:
    return scenario_labels(dataset()[0]) is not None


def earlier_position_date(days: int = 30) -> pd.Timestamp | None:
    """A date `days` before the latest one that every source holds and whose windows the data still covers."""
    _, series, latest = dataset()
    common = functools.reduce(lambda a, b: a.intersection(b), (frame.index for frame in series.values()))
    candidates = common[common <= latest - pd.Timedelta(days=days)]
    if candidates.empty:
        return None
    date = candidates[-1]
    data_start = max(frame.index[0] for frame in series.values())
    return date if min(first_dates(date).values()) >= data_start else None


def assert_close(test: unittest.TestCase, expected, actual, path: str = "model") -> None:
    """Deep comparison of JSON-like values: exact for text, ints and structure, within REL_TOL for floats."""
    if isinstance(expected, dict):
        test.assertIsInstance(actual, dict, path)
        test.assertEqual(sorted(expected), sorted(actual), path)
        for key in expected:
            assert_close(test, expected[key], actual[key], f"{path}.{key}")
    elif isinstance(expected, list):
        test.assertIsInstance(actual, list, path)
        test.assertEqual(len(expected), len(actual), path)
        for i, (e, a) in enumerate(zip(expected, actual)):
            assert_close(test, e, a, f"{path}[{i}]")
    elif isinstance(expected, float) or isinstance(actual, float):
        test.assertTrue(
            math.isclose(expected, actual, rel_tol=REL_TOL, abs_tol=ABS_TOL),
            f"{path}: committed {expected} != retrained {actual}",
        )
    else:
        test.assertEqual(expected, actual, path)


class TrainedModel(unittest.TestCase):
    """Shares one training run on ml/data across the tests of a class."""

    @classmethod
    def setUpClass(cls):
        cls.profile, cls.series, cls.as_of = dataset()
        cls.features = build_features(cls.profile, cls.series, cls.as_of)
        cls.model, cls.assigned = train(cls.features, cls.as_of)
        cls.scores = cls.model.scores(cls.features)
        cls.rows = assignments(cls.model, cls.features, cls.profile)
        cls.by_id = {c.id: c for c in cls.model.clusters}


def read_assignments(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, index_col="kode_uker", keep_default_na=False)


def assert_assignments_close(test: unittest.TestCase, expected: pd.DataFrame, actual: pd.DataFrame) -> None:
    """Same offices, columns, clusters and text; numbers within ABS_TOL. "" in a CSV is a missing value."""
    test.assertEqual(list(expected.columns), list(actual.columns))
    test.assertEqual(list(expected.index), list(actual.index))
    for column in ("nama", "tipe", "area", "cluster_label", "cluster_urgency", "urgency", "anomalies"):
        test.assertEqual(expected[column].astype(str).tolist(), actual[column].astype(str).tolist(), column)
    test.assertEqual(expected["cluster_id"].tolist(), actual["cluster_id"].tolist())
    numeric = [c for c in expected.columns if c == "distance" or c.startswith(("value_", "score_"))]

    def as_float(frame: pd.DataFrame) -> np.ndarray:
        return frame[numeric].replace("", np.nan).astype(float).to_numpy()

    np.testing.assert_allclose(as_float(actual), as_float(expected), rtol=0, atol=ABS_TOL)


class CommittedArtifactsTest(TrainedModel):
    """The committed model, assignments and report are exactly what training on ml/data produces today.

    Fails when the code or the data changed without re-running scripts/run_clustering.py.
    """

    def test_committed_model_json_matches_retraining(self):
        committed = json.loads(MODEL_PATH.read_text(encoding="utf-8"))
        retrained = json.loads(json.dumps(asdict(self.model), allow_nan=False))
        assert_close(self, committed, retrained)

    def test_committed_assignments_csv_matches_retraining(self):
        assert_assignments_close(self, read_assignments(ASSIGNMENTS_PATH), self.rows)

    def test_committed_report_matches_retraining(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "report.md"
            write_report(path, self.model, self.rows, scenario_labels(self.profile))
            self.assertEqual(path.read_text(encoding="utf-8"), REPORT_PATH.read_text(encoding="utf-8"))

    def test_committed_model_alone_reproduces_the_committed_assignment(self):
        loaded = ClusterModel.load(MODEL_PATH)
        committed = pd.read_csv(ASSIGNMENTS_PATH, index_col="kode_uker")
        self.assertEqual(loaded.predict(self.features).tolist(), committed["cluster_id"].tolist())
        sizes = committed["cluster_id"].value_counts()
        expected = {c.id: int(sizes.get(c.id, 0)) for c in loaded.clusters}
        self.assertEqual({c.id: c.size for c in loaded.clusters}, expected)


class ModelRulesTest(TrainedModel):
    """The trained model obeys the rules described in model.py and reports/clustering_evaluation.md."""

    def test_metadata(self):
        self.assertEqual(self.model.version, MODEL_VERSION)
        self.assertEqual(self.model.as_of, str(self.as_of.date()))
        self.assertEqual(self.model.metrics, list(METRIC_CODES))
        self.assertEqual(self.model.k_selected_by, "silhouette")

    def test_k_is_the_best_silhouette_among_the_k_that_name_every_required_metric(self):
        table = self.model.k_selection
        self.assertEqual([row["k"] for row in table], list(K_RANGE))
        eligible = [row for row in table if not row["missing"]]
        self.assertTrue(eligible, "no k names every required metric")
        best = max(eligible, key=lambda row: row["silhouette"])
        self.assertEqual(self.model.k, best["k"])
        for row in table:
            self.assertTrue(-1.0 <= row["silhouette"] <= 1.0)
            self.assertGreater(row["inertia"], 0)
        inertias = [row["inertia"] for row in table]
        self.assertEqual(inertias, sorted(inertias, reverse=True), "inertia must fall as k grows")

    def test_cluster_ids_are_contiguous_with_a_single_normal_cluster_first(self):
        ids = [c.id for c in self.model.clusters]
        self.assertEqual(ids, list(range(len(ids))))
        labels = [c.label for c in self.model.clusters]
        self.assertEqual(labels[0], NORMAL_LABEL)
        self.assertEqual(labels.count(NORMAL_LABEL), 1)
        self.assertEqual(len(set(labels)), len(labels), "labels must be unique")
        centres = sum(len(c.centers) for c in self.model.clusters)
        self.assertEqual(centres, self.model.k, "every K-Means centre belongs to exactly one cluster")

    def test_every_office_is_in_exactly_one_non_empty_cluster(self):
        self.assertEqual(len(self.assigned), len(self.profile))
        self.assertFalse(self.assigned.isna().any())
        self.assertEqual(sum(c.size for c in self.model.clusters), len(self.profile))
        for cluster in self.model.clusters:
            self.assertGreater(cluster.size, 0, cluster.label)

    def test_normal_centres_have_no_anomaly(self):
        normal = self.model.clusters[0]
        self.assertEqual((normal.urgency, normal.anomalies), ("info", []))
        for centre in normal.centers:
            self.assertLess(max(centre.values()), ANOMALY_WARNING)

    def test_anomaly_clusters_are_named_and_graded_by_their_centre(self):
        for cluster in self.model.clusters[1:]:
            self.assertEqual(len(cluster.centers), 1, cluster.label)
            centre = pd.Series(cluster.centers[0])
            flagged = flagged_metrics(centre)
            self.assertTrue(flagged, f"{cluster.label}: an anomaly cluster needs a centre score >= {ANOMALY_WARNING}")
            self.assertEqual(cluster.anomalies, flagged)
            self.assertEqual(cluster.urgency, urgency(float(centre.max())))
            phrases = ", ".join(METRIC_BY_CODE[c].anomaly_phrase for c in flagged[:MAX_LABEL_METRICS])
            self.assertTrue(cluster.label.startswith(phrases), f"{cluster.label!r} vs {phrases!r}")

    def test_anomaly_clusters_run_from_mildest_to_most_severe(self):
        centres = np.array([[c.centers[0][m] for m in self.model.metrics] for c in self.model.clusters[1:]])
        self.assertEqual(severity_order(centres).tolist(), list(range(len(centres))))

    def test_scores_are_finite_and_inside_the_cap(self):
        self.assertFalse(self.scores.isna().any().any())
        self.assertTrue(((self.scores >= 0) & (self.scores <= SCORE_CAP)).all().all())
        for code, reference in self.model.reference.items():
            self.assertTrue(np.isfinite(reference["median"]), code)
            self.assertGreater(reference["scale"], 0, code)

    def test_each_office_sits_at_its_nearest_centre_unless_it_names_none_of_its_critical_metrics(self):
        centres, ids = self.model.center_table()
        distance = np.linalg.norm(self.scores.to_numpy()[:, None, :] - centres[None, :, :], axis=2)
        nearest_id = pd.Series(ids[distance.argmin(axis=1)], index=self.scores.index)
        critical = {o: flagged_metrics(self.scores.loc[o], ANOMALY_CRITICAL) for o in self.scores.index}
        moved = pd.Series(
            [bool(critical[o]) and not set(critical[o]) & set(self.by_id[i].anomalies) for o, i in nearest_id.items()],
            index=nearest_id.index,
        )
        self.assertEqual(self.assigned[~moved].tolist(), nearest_id[~moved].tolist())
        # A critical metric can only be named when some cluster names it: on another dataset a rare anomaly may
        # have no cluster, and such an office falls back to the nearest anomaly cluster (see test_clustering.py).
        named = {code for c in self.model.clusters for code in c.anomalies}
        for office in self.assigned.index:
            cluster = self.by_id[self.assigned[office]]
            if moved[office]:
                self.assertEqual(cluster.id, self.model.critical_cluster(self.scores.loc[office]), office)
            if critical[office]:
                self.assertNotEqual(cluster.id, 0, office)
            if set(critical[office]) & named:
                self.assertTrue(set(critical[office]) & set(cluster.anomalies),
                                f"{office}: {cluster.label} names none of {critical[office]}")
        own = [min(np.linalg.norm(self.scores.loc[o].to_numpy() - np.array([c[m] for m in self.model.metrics]))
                   for c in self.by_id[i].centers) for o, i in self.assigned.items()]
        np.testing.assert_allclose(self.rows["distance"].to_numpy(), own)

    def test_no_critical_office_stays_in_normal(self):
        critical = self.rows["urgency"] == "critical"
        self.assertFalse((critical & (self.assigned == 0)).any(), self.rows.index[critical & (self.assigned == 0)].tolist())

    def test_cluster_centroid_is_the_mean_score_of_its_members(self):
        for cluster in self.model.clusters:
            members = self.scores[self.assigned == cluster.id]
            assert_close(self, members.mean().to_dict(), cluster.centroid, f"centroid of {cluster.label}")

    def test_offices_own_urgency_follows_their_highest_score(self):
        self.assertEqual(self.rows["urgency"].tolist(), self.scores.max(axis=1).map(urgency).tolist())
        for office, text in self.rows["anomalies"].items():
            self.assertEqual(text.split(",") if text else [], flagged_metrics(self.scores.loc[office]))

    def test_scenarios_are_never_an_input(self):
        profile = self.profile.drop(columns=SCENARIO_COLUMN, errors="ignore")
        features = build_features(profile, self.series, self.as_of)
        pd.testing.assert_frame_equal(features, self.features)


class StabilityTest(TrainedModel):
    """Same input, same clusters; small changes in the input order barely move anything."""

    def test_training_twice_gives_the_same_model(self):
        model, assigned = train(self.features, self.as_of)
        pd.testing.assert_series_equal(assigned, self.assigned)
        self.assertEqual([c.label for c in model.clusters], [c.label for c in self.model.clusters])

    def test_office_order_barely_changes_the_clusters(self):
        # k is fixed to the model's: silhouette is nearly flat over K_RANGE, so on another dataset a new row order
        # may pick another k (seen: 10 -> 6), which is a property of the data, not instability of K-Means.
        # Compared by each cluster's main anomaly (Normal for none): a borderline third metric may come and go in
        # a label ("CIR tinggi, BOPO tinggi" vs "CIR tinggi, BOPO tinggi, Kredit turun").
        def main_anomaly(model: ClusterModel) -> dict[int, str]:
            return {c.id: c.anomalies[0] if c.anomalies else NORMAL_LABEL for c in model.clusters}

        expected = self.assigned.map(main_anomaly(self.model))
        for seed in range(3):
            model, assigned = train(self.features.sample(frac=1, random_state=seed), self.as_of, k=self.model.k)
            main = main_anomaly(model)
            self.assertEqual(sorted(main.values()), sorted(main_anomaly(self.model).values()), f"shuffle {seed}")
            same = (assigned.reindex(expected.index).map(main) == expected).mean()
            self.assertGreaterEqual(same, MIN_SHUFFLE_AGREEMENT, f"shuffle {seed}")

    def test_predicting_a_subset_matches_predicting_everything(self):
        subset = self.features.iloc[::7]
        pd.testing.assert_series_equal(self.model.predict(subset), self.assigned.loc[subset.index])


class PlantedAnomalyTest(TrainedModel):
    """Planting one worst-case metric in healthy offices (no retraining) must move them to a matching cluster."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        normal = cls.assigned.index[cls.assigned == 0]
        # Lending offices of the Normal cluster: every metric applies to them.
        cls.healthy = normal[cls.features.loc[normal, "kredit"].notna()]
        if cls.healthy.empty:
            raise unittest.SkipTest("no lending office in the Normal cluster to plant anomalies in")

    def planted(self, code: str) -> pd.Series:
        features = self.features.loc[self.healthy].copy()
        features[code] = WORST_VALUE[code]
        return self.model.predict(features)

    def test_the_median_office_is_normal(self):
        median = pd.DataFrame([{code: self.model.reference[code]["median"] for code in METRIC_CODES}])
        self.assertEqual(self.model.predict(median).tolist(), [0])

    def test_a_worst_case_metric_scores_the_cap_and_makes_the_office_critical(self):
        for code in METRIC_CODES:
            with self.subTest(metric=code):
                features = self.features.loc[self.healthy].copy()
                features[code] = WORST_VALUE[code]
                scores = self.model.scores(features)
                self.assertTrue((scores[code] == SCORE_CAP).all())
                self.assertTrue((scores.max(axis=1).map(urgency) == "critical").all())

    def test_a_worst_case_metric_moves_healthy_offices_to_a_cluster_naming_it(self):
        for code in METRIC_CODES:
            with self.subTest(metric=code):
                moved = self.planted(code).map(lambda i: code in self.by_id[i].anomalies)
                self.assertTrue(moved.all(), f"{(~moved).sum()} of {len(moved)} offices stay elsewhere")

    # Finding #101: no cluster names "Kredit turun" alone, so nearest-centre alone left a healthy office whose
    # loans fall to zero (Kredit score 6, critical) in "Normal" (41 of 44 offices in ml/data). `predict` now
    # moves a critical office out of Normal to the nearest cluster naming its worst critical metric.
    def test_finding_loans_falling_to_zero_leave_the_normal_cluster(self):
        moved = self.planted("kredit").map(lambda i: "kredit" in self.by_id[i].anomalies)
        self.assertTrue(moved.all(), f"{(~moved).sum()} of {len(moved)} offices stay in a cluster without kredit")



@unittest.skipUnless(has_scenarios(), f"no {SCENARIO_COLUMN} ground truth in ml/data/meta/uko_profile.csv")
class ScenarioQualityTest(TrainedModel):
    """Agreement with the ground-truth scenarios stays near the values in reports/clustering_evaluation.md.

    The gates are baselines for the synthetic ml/data only, where the generator plants each office's scenario;
    they are checked only on that dataset (BASELINE_DATASET) and are not targets for real data. Scenarios are
    read from the data, and only those present are checked.
    """

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.scenario = scenario_labels(cls.profile)
        cls.scenarios = sorted(cls.scenario.dropna().unique())

    def skip_unless_baseline_dataset(self):
        dataset_id = (str(self.as_of.date()), len(self.profile))
        if dataset_id != BASELINE_DATASET:
            self.skipTest(
                f"quality gates are baselines for the synthetic ml/data {BASELINE_DATASET}, not for {dataset_id}; "
                "measure new ones from reports/clustering_evaluation.md"
            )

    def test_agreement_with_the_scenarios(self):
        self.skip_unless_baseline_dataset()
        if len(self.scenarios) < 2:
            self.skipTest("agreement needs at least two scenarios")
        result = agreement(self.scenario, self.assigned)
        self.assertGreaterEqual(result["ari"], MIN_ARI)
        self.assertGreaterEqual(result["nmi"], MIN_NMI)

    def test_every_known_scenario_in_the_data_is_evaluated(self):
        table = detection(self.model, self.scenario, self.rows)
        expected = [s for s in EXPECTED_ANOMALIES if s in self.scenarios]
        self.assertEqual(table["Skenario"].tolist(), expected)

    def test_planted_scenarios_are_detected(self):
        self.skip_unless_baseline_dataset()
        table = detection(self.model, self.scenario, self.rows).set_index("Skenario")
        for scenario in self.scenarios:
            for gates, column in (
                (MIN_DETECTION_BY_CLUSTER, "Terdeteksi lewat klaster"),
                (MIN_DETECTION_BY_SCORE, "Terdeteksi lewat skor UKO"),
            ):
                if scenario in gates:
                    with self.subTest(scenario=scenario, by=column):
                        self.assertGreaterEqual(table.loc[scenario, column], gates[scenario])


class CommandLineTest(unittest.TestCase):
    """scripts/run_clustering.py end to end, writing into a temporary folder."""

    def run_script(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(RUN_SCRIPT), *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=ML_ROOT,
            timeout=600,
        )

    def outputs(self, folder: str) -> list[str]:
        base = Path(folder)
        return ["--model", str(base / "m.json"), "--assignments", str(base / "a.csv"), "--report", str(base / "r.md")]

    def test_default_run_writes_strict_json_csv_and_report(self):
        offices = len(dataset()[0])
        with tempfile.TemporaryDirectory() as folder:
            result = self.run_script(*self.outputs(folder))
            self.assertEqual(result.returncode, 0, result.stderr)
            model = json.loads((Path(folder) / "m.json").read_text(encoding="utf-8"))  # allow_nan=False on save
            rows = pd.read_csv(Path(folder) / "a.csv")
            report = (Path(folder) / "r.md").read_text(encoding="utf-8")
        self.assertEqual(len(rows), offices)
        self.assertEqual(sum(c["size"] for c in model["clusters"]), offices)
        self.assertIn(f"{offices} UKO, {len(model['clusters'])} klaster", result.stdout)
        for cluster in model["clusters"]:
            self.assertIn(f"{cluster['id']}: {cluster['label']} [{cluster['urgency']}]", result.stdout)
        self.assertTrue(report.startswith("# Evaluasi Anomaly Clustering UKO"))

    def test_fixed_k_and_an_earlier_position_date(self):
        as_of = earlier_position_date()
        if as_of is None:
            self.skipTest("the data has no earlier date whose windows it fully covers")
        k = min(K_RANGE)
        day = str(as_of.date())
        with tempfile.TemporaryDirectory() as folder:
            result = self.run_script("--k", str(k), "--as-of", day, *self.outputs(folder))
            self.assertEqual(result.returncode, 0, result.stderr)
            model = json.loads((Path(folder) / "m.json").read_text(encoding="utf-8"))
        self.assertEqual((model["k"], model["k_selected_by"], model["as_of"]), (k, "--k", day))

    def run_on_edited_profile(self, edit_profile) -> str:
        """Runs the CLI on a copy of ml/data whose uko_profile.csv rows and columns went through `edit_profile`,
        checks it gives the committed model and assignments (scenarios are never an input), returns the report."""
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / "data"
            shutil.copytree(ML_ROOT / "data", data)
            profile_path = data / "meta" / "uko_profile.csv"
            with profile_path.open(encoding="utf-8", newline="") as file:
                table = list(csv.DictReader(file))
            columns, table = edit_profile(list(table[0]), table)
            with profile_path.open("w", encoding="utf-8", newline="") as file:
                writer = csv.DictWriter(file, fieldnames=columns, extrasaction="ignore")
                writer.writeheader()
                writer.writerows(table)

            result = self.run_script("--data-dir", str(data), *self.outputs(folder))
            self.assertEqual(result.returncode, 0, result.stderr)
            model = json.loads((Path(folder) / "m.json").read_text(encoding="utf-8"))
            rows = read_assignments(Path(folder) / "a.csv")
            report = (Path(folder) / "r.md").read_text(encoding="utf-8")
        assert_close(self, json.loads(MODEL_PATH.read_text(encoding="utf-8")), model)
        assert_assignments_close(self, read_assignments(ASSIGNMENTS_PATH), rows)
        for section in ("## Metode", "## Pemilihan jumlah klaster", "## Profil klaster", "Sebaran tipe kantor"):
            self.assertIn(section, report)
        return report

    def assert_trains_without_scenario_evaluation(self, edit_profile) -> None:
        report = self.run_on_edited_profile(edit_profile)
        self.assertNotIn("Evaluasi terhadap skenario", report)
        self.assertIn(NO_SCENARIO_TEXT, report)

    @unittest.skipUnless(has_scenarios(), f"ml/data has no {SCENARIO_COLUMN} column to remove")
    def test_data_without_scenarios_trains_the_same_model_and_reports_without_the_evaluation(self):
        # Real data has no ground truth: drop the scenario columns from a copy of ml/data (#102).
        self.assert_trains_without_scenario_evaluation(
            lambda columns, table: ([c for c in columns if c not in SCENARIO_COLUMNS], table)
        )

    @unittest.skipUnless(has_scenarios(), f"ml/data has no {SCENARIO_COLUMN} column to blank")
    def test_blank_scenario_column_counts_as_no_column(self):
        # The columns are there but every cell is empty (or whitespace), as in an exported template (#102).
        def blank(columns, table):
            return columns, [{**row, **{c: " " if i % 2 else "" for c in SCENARIO_COLUMNS}}
                             for i, row in enumerate(table)]

        self.assert_trains_without_scenario_evaluation(blank)

    @unittest.skipUnless(has_scenarios(), f"ml/data has no {SCENARIO_COLUMN} column to blank")
    def test_partly_blank_scenario_column_evaluates_only_the_offices_that_have_one(self):
        # Every third office loses its scenario: the evaluation covers the others only (#102).
        def blank_some(columns, table):
            return columns, [{**row, **({c: "" for c in SCENARIO_COLUMNS} if i % 3 == 0 else {})}
                             for i, row in enumerate(table)]

        offices = len(dataset()[0])
        report = self.run_on_edited_profile(blank_some)
        self.assertIn("## Evaluasi terhadap skenario", report)
        self.assertIn(partial_text(offices - len(range(0, offices, 3)), offices), report)
        self.assertNotIn(NO_SCENARIO_TEXT, report)

    def test_invalid_arguments_fail_without_writing(self):
        profile, _, latest = dataset()
        after_the_data = str((latest + pd.Timedelta(days=1)).date())
        for args in (("--k", str(len(profile))), ("--k", "1"), ("--as-of", after_the_data)):
            with self.subTest(args=args), tempfile.TemporaryDirectory() as folder:
                result = self.run_script(*args, *self.outputs(folder))
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("ValueError", result.stderr)
                self.assertEqual(list(Path(folder).iterdir()), [])


if __name__ == "__main__":
    unittest.main()
