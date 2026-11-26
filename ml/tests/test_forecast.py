"""Unit tests for the t+1 forecast. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import scipy  # noqa: F401
except ImportError:
    raise unittest.SkipTest("Forecast tests need scipy (ml/requirements-ews.txt)")

from forecast.backtest import choose_models, run_backtest, score  # noqa: E402
from forecast.models import EwmaForecaster, NaiveForecaster  # noqa: E402
from forecast.series import contexts, forecastable, share  # noqa: E402
from run_forecast import BATCH_SIZE, batch_bodies, forecast_next_day  # noqa: E402


def frame(columns: dict[str, list[float]]) -> pd.DataFrame:
    """A daily frame starting 2026-01-01 with one column per office."""
    length = len(next(iter(columns.values())))
    return pd.DataFrame(columns, index=pd.date_range("2026-01-01", periods=length))


class SeriesTest(unittest.TestCase):
    def test_share_is_a_percentage_and_nan_without_loans(self):
        part = frame({"a": [1.0, 2.0], "b": [1.0, 1.0]})
        whole = frame({"a": [10.0, 20.0], "b": [0.0, 0.0]})
        result = share(part, whole)
        self.assertEqual(result["a"].tolist(), [10.0, 10.0])
        self.assertTrue(result["b"].isna().all())

    def test_forecastable_drops_all_zero_and_missing_latest(self):
        data = frame({"ok": [1.0, 2.0], "zero": [0.0, 0.0], "gone": [1.0, np.nan]})
        self.assertEqual(list(forecastable(data).columns), ["ok"])

    def test_contexts_pad_short_history_with_nan(self):
        data = frame({"a": [1.0, 2.0, 3.0]})
        result = contexts(data, end=1, length=4)
        self.assertEqual(result.shape, (1, 4))
        self.assertTrue(np.isnan(result[0, :2]).all())
        self.assertEqual(result[0, 2:].tolist(), [1.0, 2.0])


class ForecasterTest(unittest.TestCase):
    def test_naive_repeats_the_last_value_inside_its_range(self):
        history = np.array([[np.nan, 10.0, 11.0, 12.0, 11.0, 12.0]])
        lower, median, upper = NaiveForecaster().predict(history)[0]
        self.assertEqual(median, 12.0)
        self.assertLessEqual(lower, median)
        self.assertGreaterEqual(upper, median)

    def test_ewma_follows_a_steady_trend(self):
        rng = np.random.default_rng(0)
        history = (np.arange(100) * 2.0 + 1000 + rng.normal(0, 0.5, 100))[None, :]
        lower, median, upper = EwmaForecaster().predict(history)[0]
        self.assertAlmostEqual(median, history[0, -1] + 2.0, delta=1.0)
        self.assertLess(lower, median)
        self.assertGreater(upper, median)

    def test_forecasts_are_never_negative(self):
        history = np.array([[5.0, 4.0, 3.0, 2.0, 1.0, 0.0] * 10])
        self.assertTrue((EwmaForecaster().predict(history) >= 0).all())


class BacktestTest(unittest.TestCase):
    def setUp(self):
        days = 80
        self.frames = {
            "dpk": frame({"1001": list(1000 + np.arange(days) * 5.0), "1002": [500.0] * days}),
        }

    def test_backtest_scores_each_model_per_series(self):
        results = run_backtest([NaiveForecaster(), EwmaForecaster()], self.frames, days=10, length=64)
        self.assertEqual(len(results), 2 * 2 * 10)
        scores = score(results)
        self.assertEqual(set(scores["model"]), {"naive", "ewma"})
        self.assertTrue(((scores["coverage"] >= 0) & (scores["coverage"] <= 1)).all())

    def test_choose_models_prefers_lower_error_then_simpler(self):
        scores = pd.DataFrame(
            {
                "series": ["dpk", "dpk", "npl", "npl"],
                "model": ["naive", "ewma", "naive", "ewma"],
                "wape": [0.02, 0.01, 0.01, 0.01],
            }
        )
        self.assertEqual(choose_models(scores), {"dpk": "ewma", "npl": "naive"})

    def test_next_day_payload_targets_the_day_after_the_data(self):
        forecasters = {"naive": NaiveForecaster()}
        rows = forecast_next_day(forecasters, self.frames, {}, length=64)
        self.assertEqual({row["ukoCode"] for row in rows}, {"1001", "1002"})
        self.assertTrue(all(row["date"] == "2026-03-22" for row in rows))
        self.assertTrue(all(row["lower"] <= row["value"] <= row["upper"] for row in rows))
        self.assertTrue(all(row["model"] == "naive" for row in rows))


class BatchBodiesTest(unittest.TestCase):
    def test_only_the_first_batch_resets_and_only_the_last_carries_the_hash(self):
        rows = [{"ukoCode": str(i)} for i in range(BATCH_SIZE * 2 + 1)]
        bodies = batch_bodies("2026-10-31", rows, "f" * 64)
        self.assertEqual([body["reset"] for body in bodies], [True, False, False])
        self.assertEqual(["inputHash" in body for body in bodies], [False, False, True])
        self.assertEqual(bodies[-1]["inputHash"], "f" * 64)
        self.assertEqual(sum(len(body["forecasts"]) for body in bodies), len(rows))

    def test_a_single_batch_resets_and_carries_the_hash(self):
        [body] = batch_bodies("2026-10-31", [], "f" * 64)
        self.assertTrue(body["reset"])
        self.assertEqual(body["inputHash"], "f" * 64)

    def test_no_hash_without_one(self):
        self.assertTrue(all("inputHash" not in body for body in batch_bodies("2026-10-31", [{}], None)))


if __name__ == "__main__":
    unittest.main()
