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
from datagen.finance import amortise, safe_ratio, ytd_cumsum  # noqa: E402
from datagen.hierarchy import build_hierarchy, office_groups  # noqa: E402
from datagen.loan import monthly_allowance_charge  # noqa: E402
from datagen.rates import bi_rate_path, smooth_toward  # noqa: E402
from datagen.scenarios import SCENARIOS, logistic_path  # noqa: E402
from datagen.shocks import (  # noqa: E402
    FactorLoadings, JumpDraws, garch_returns, hierarchical_shocks, standardized_t,
)
from datagen.validation import ljung_box, validate  # noqa: E402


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

    def test_jump_raises_volatility_and_next_jump_probability(self):
        n_days = 3
        shocks = np.ones((1, 1, n_days))
        no_jump = JumpDraws(np.full((1, 1), 5.0), np.ones((1, 1, n_days)), np.full((1, 1, n_days), -0.2))
        with_jump = JumpDraws(no_jump.annual_intensity, np.array([[[0.0, 1.0, 1.0]]]), no_jump.size)
        base = garch_returns(shocks, np.full((1, 1), 0.01), np.ones(n_days), no_jump)
        out = garch_returns(shocks, np.full((1, 1), 0.01), np.ones(n_days), with_jump)
        self.assertLess(out[0, 0, 0], -0.15)  # the jump itself
        self.assertGreater(out[0, 0, 1], 2 * base[0, 0, 1])  # a volatile period follows the jump

    def test_ljung_box_detects_clustering(self):
        rng = np.random.default_rng(0)
        calm = np.abs(rng.normal(size=600))
        clustered = np.abs(rng.normal(size=600) * np.repeat(rng.choice([0.5, 3.0], 30), 20))
        self.assertLess(ljung_box(calm), 18.307)
        self.assertGreater(ljung_box(clustered), 18.307)


class FinanceTest(unittest.TestCase):
    def test_ytd_cumsum_resets_every_january(self):
        calendar = build_calendar()
        cumulative = ytd_cumsum(np.ones((1, calendar.n_days)), calendar)[0]
        self.assertEqual(cumulative[calendar.labels.index("2025-12-31")], 365)
        self.assertEqual(cumulative[calendar.labels.index("2026-01-01")], 1)

    def test_safe_ratio_is_nan_where_ratio_does_not_apply(self):
        out = safe_ratio(np.array([5.0, 6.0, 1.0]), np.array([0.0, 3.0, -4.0]))
        np.testing.assert_array_equal(out, [np.nan, 2.0, np.nan])

    def test_amortise_spreads_cost_and_keeps_total(self):
        amounts = np.zeros((1, 10))
        amounts[0, 2] = 90.0
        out = amortise(amounts, 3)
        np.testing.assert_allclose(out[0], [0, 0, 30, 30, 30, 0, 0, 0, 0, 0])

    def test_allowance_change_is_accrued_over_following_months(self):
        calendar = build_calendar()
        required = np.zeros((1, calendar.n_days))
        feb_end = calendar.labels.index("2025-02-28")
        required[0, feb_end:] = 90.0  # requirement steps up during February
        charge = monthly_allowance_charge(required, np.array([0]), calendar)[0]
        self.assertEqual(charge[: feb_end + 1].sum(), 0.0)  # nothing booked before the month-end run
        self.assertAlmostEqual(charge.sum(), 90.0)
        mar, may = calendar.labels.index("2025-03-15"), calendar.labels.index("2025-05-15")
        self.assertAlmostEqual(charge[mar] * 31, 30.0)  # a third per month, evenly over its days
        self.assertAlmostEqual(charge[may] * 31, 30.0)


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

    def test_inapplicable_ratios_are_nan_in_csv(self):
        ratio = self.tables["ratio/rasio_keuangan_harian.csv"]
        kk_coc = ratio[(ratio["TIPE KANTOR"] == cfg.KANTOR_KAS) & (ratio["INDIKATOR_RASIO"] == "COC (%)")]
        self.assertTrue(kk_coc.iloc[:, -1].isna().all())

    def test_all_validation_checks_pass(self):
        result = validate(self.tables, build_calendar())
        failed = [f"{c.name}: {c.detail}" for c in result.checks if not c.passed]
        self.assertEqual(failed, [])


if __name__ == "__main__":
    unittest.main()
