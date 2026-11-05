"""Unit tests for the dataset generator. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from datagen import generate_all, simulate  # noqa: E402
from datagen import config as cfg  # noqa: E402
from datagen.bank_calendar import build_calendar, spread_over_windows  # noqa: E402
from datagen.finance import safe_ratio, ytd_cumsum  # noqa: E402
from datagen.hierarchy import build_hierarchy, office_groups  # noqa: E402
from datagen.rates import bi_rate_path, smooth_toward  # noqa: E402
from datagen.scenarios import SCENARIOS, logistic_path  # noqa: E402
from datagen.shocks import FactorLoadings, garch_returns, hierarchical_shocks, standardized_t  # noqa: E402
from datagen.validation import validate  # noqa: E402


class CalendarTest(unittest.TestCase):
    def setUp(self):
        self.calendar = build_calendar()

    def test_weekends_and_holidays_are_closed(self):
        labels = self.calendar.labels
        self.assertFalse(self.calendar.business[labels.index("2025-01-04")])  # Saturday
        self.assertFalse(self.calendar.business[labels.index("2025-03-31")])  # Idulfitri
        self.assertFalse(self.calendar.business[labels.index("2026-03-23")])  # cuti bersama
        self.assertTrue(self.calendar.business[labels.index("2025-01-02")])

    def test_spread_over_windows_sums_to_total_per_group(self):
        spread = spread_over_windows(self.calendar.payroll, 0.012, self.calendar.month_key)
        for key in np.unique(self.calendar.month_key):
            self.assertAlmostEqual(spread[self.calendar.month_key == key].sum(), 0.012)


class RatesTest(unittest.TestCase):
    def test_bi_rate_follows_decisions(self):
        path = bi_rate_path(["2025-01-01", "2025-01-16", "2025-09-18", "2026-10-31"])
        np.testing.assert_allclose(path, [6.00, 5.75, 4.75, 5.75])

    def test_smoothing_moves_toward_target_with_lag(self):
        target = np.r_[np.full(10, 1.0), np.full(200, 2.0)]
        out = smooth_toward(target, half_life_days=30)
        self.assertAlmostEqual(out[9], 1.0)
        self.assertAlmostEqual(out[40], 1.5, places=1)
        self.assertLess(out[-1], 2.0)


class ShockTest(unittest.TestCase):
    def test_loadings_must_sum_to_one(self):
        with self.assertRaises(ValueError):
            FactorLoadings(office=0.9)

    def test_standardized_t_has_unit_variance_and_fat_tails(self):
        draws = standardized_t(np.random.default_rng(0), 400_000)
        self.assertAlmostEqual(draws.var(), 1.0, delta=0.05)
        self.assertGreater(((draws - draws.mean()) ** 4).mean() / draws.var() ** 2 - 3, 1.0)

    def test_offices_in_same_kc_share_more_than_other_regions(self):
        offices = build_hierarchy()
        groups = office_groups(offices)
        z = hierarchical_shocks(np.random.default_rng(1), groups, 1, 3000)[:, 0, :]
        corr = np.corrcoef(z)
        same_kc = corr[0, 1]  # KC 1001 and its KCP
        other_region = corr[0, len(offices) - 2]  # last UKO of region 2
        self.assertGreater(same_kc, other_region + 0.1)

    def test_garch_returns_are_zero_on_closed_days(self):
        active = np.array([True, False, True, True])
        shocks = np.array([[[3.0, 1.0, 1.0, 1.0]]])  # a 3-sigma day, then ordinary days
        out = garch_returns(shocks, np.full((1, 1), 0.01), active)
        self.assertEqual(out[0, 0, 1], 0.0)
        self.assertGreater(out[0, 0, 2], 0.01)  # volatility stays elevated after the large shock
        self.assertGreater(out[0, 0, 2], out[0, 0, 3])  # ... and decays back


class FinanceTest(unittest.TestCase):
    def test_ytd_cumsum_resets_every_january(self):
        calendar = build_calendar()
        cumulative = ytd_cumsum(np.ones((1, calendar.n_days)), calendar)[0]
        self.assertEqual(cumulative[calendar.labels.index("2025-12-31")], 365)
        self.assertEqual(cumulative[calendar.labels.index("2026-01-01")], 1)

    def test_safe_ratio_handles_zero_denominator(self):
        np.testing.assert_array_equal(safe_ratio(np.array([5.0, 6.0]), np.array([0.0, 3.0])), [0.0, 2.0])


class ScenarioTest(unittest.TestCase):
    def test_logistic_path_is_not_linear(self):
        path = logistic_path(0.02, 0.06, mid=100, width=20, n_days=200)
        self.assertAlmostEqual(path[0], 0.02, places=3)
        self.assertAlmostEqual(path[-1], 0.06, places=3)
        self.assertAlmostEqual(path[100], 0.04)
        self.assertLess(path[50] - path[0], path[110] - path[90])  # steepest around the midpoint

    def test_every_area_mixes_several_scenarios(self):
        sim = simulate()
        frame = pd.DataFrame({"area": sim.offices["NAMA AREA"], "scenario": sim.profiles.scenario})
        per_area = frame[frame["area"] != cfg.RO_AREA_LABEL].groupby("area")["scenario"].nunique()
        self.assertTrue((per_area >= 4).all())
        self.assertTrue(set(sim.profiles.scenario) <= set(SCENARIOS))


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tables = generate_all()

    def test_generation_is_deterministic(self):
        again = generate_all()
        for path in ("dpk/dpk_tabungan_harian.csv", "ratio/rasio_keuangan_harian.csv", "loan/loan_npl_total_harian.csv"):
            pd.testing.assert_frame_equal(self.tables[path], again[path])

    def test_all_validation_checks_pass(self):
        result = validate(self.tables, build_calendar())
        failed = [f"{c.name}: {c.detail}" for c in result.checks if not c.passed]
        self.assertEqual(failed, [])


if __name__ == "__main__":
    unittest.main()
