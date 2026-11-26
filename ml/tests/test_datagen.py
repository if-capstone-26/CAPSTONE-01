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
from datagen.layout import key_only, to_long, to_wide, with_office_meta  # noqa: E402
from datagen.loan import monthly_allowance_charge  # noqa: E402
from datagen.rates import bi_rate_path, smooth_toward  # noqa: E402
from datagen.rkap import RKAP_GROWTH, base_day, split_by_office  # noqa: E402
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
        self.assertAlmostEqual(charge[mar] * 31, 90.0)  # booked in full next month, evenly over its days
        self.assertEqual(charge[may], 0.0)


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
        profile = self.tables[cfg.PROFILE_TABLE]
        kantor_kas = profile.loc[profile["TIPE KANTOR"] == cfg.KANTOR_KAS, cfg.OFFICE_KEY]
        kk_coc = ratio[ratio[cfg.OFFICE_KEY].isin(kantor_kas) & (ratio["INDIKATOR_RASIO"] == "COC (%)")]
        self.assertGreater(len(kk_coc), 0)
        self.assertTrue(kk_coc[cfg.VALUE_COL].isna().all())

    def test_daily_tables_are_long_with_one_row_per_series_and_day(self):
        days = build_calendar().labels
        for path, table in self.tables.items():
            if path in cfg.LOOKUP_TABLES:
                continue
            self.assertEqual(list(table.columns[-2:]), [cfg.DATE_COL, cfg.VALUE_COL], path)
            self.assertFalse(any(str(c).startswith("20") for c in table.columns), path)
            self.assertEqual(len(table) % len(days), 0, path)
            self.assertEqual(list(table[cfg.DATE_COL].iloc[: len(days)]), days, path)
        self.assertEqual(list(self.tables["dpk/dpk_tabungan_harian.csv"].columns), [cfg.OFFICE_KEY, cfg.DATE_COL, cfg.VALUE_COL])
        self.assertEqual(
            list(self.tables["ratio/rasio_keuangan_harian.csv"].columns),
            [cfg.OFFICE_KEY, "INDIKATOR_RASIO", cfg.DATE_COL, cfg.VALUE_COL],
        )
        self.assertEqual(list(self.tables["rates/suku_bunga_harian.csv"].columns), ["INDIKATOR", cfg.DATE_COL, cfg.VALUE_COL])


    def test_profile_is_the_lookup_for_office_metadata(self):
        tables = self.tables
        profile = tables[cfg.PROFILE_TABLE]
        self.assertEqual(list(profile.columns[: len(cfg.META_COLS)]), cfg.META_COLS)
        self.assertFalse(profile[cfg.OFFICE_KEY].duplicated().any())
        wide = with_office_meta(to_wide(tables["loan/loan_os_total_harian.csv"]), profile)
        self.assertEqual(list(wide.columns[: len(cfg.META_COLS)]), cfg.META_COLS)
        self.assertFalse(wide[cfg.META_COLS].isna().any().any())

    def test_rkap_has_twelve_rising_months_per_area_metric_and_year(self):
        rkap = self.tables[cfg.RKAP_TABLE]
        profile = self.tables[cfg.PROFILE_TABLE]
        areas = set(profile[cfg.AREA_COL]) - {cfg.RO_AREA_LABEL}
        self.assertEqual(
            list(rkap.columns), [cfg.AREA_COL, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL, cfg.RKAP_TARGET_COL]
        )
        self.assertEqual(set(rkap[cfg.AREA_COL]), areas)
        self.assertEqual(set(rkap[cfg.RKAP_INDICATOR_COL]), set(cfg.RKAP_METRICS))
        for _, plan in rkap.groupby([cfg.AREA_COL, cfg.RKAP_INDICATOR_COL, rkap[cfg.RKAP_MONTH_COL].str[:4]]):
            self.assertEqual(len(plan), 12)
            self.assertTrue(plan[cfg.RKAP_TARGET_COL].is_monotonic_increasing)

    def test_rkap_year_end_target_grows_the_base_by_the_planned_rate(self):
        calendar = build_calendar()
        rkap = self.tables[cfg.RKAP_TABLE]
        dpk = to_wide(self.tables["dpk/dpk_dpk_iws_harian.csv"]).set_index(cfg.OFFICE_KEY)
        profile = self.tables[cfg.PROFILE_TABLE].set_index(cfg.OFFICE_KEY)
        low, high = RKAP_GROWTH
        for area in set(profile[cfg.AREA_COL]) - {cfg.RO_AREA_LABEL}:
            codes = profile.index[profile[cfg.AREA_COL] == area]
            for year in (2025, 2026):
                base = dpk.loc[codes, calendar.labels[base_day(calendar, year)]].sum()
                target = rkap.loc[
                    (rkap[cfg.AREA_COL] == area)
                    & (rkap[cfg.RKAP_INDICATOR_COL] == "DPK IWS")
                    & (rkap[cfg.RKAP_MONTH_COL] == f"{year}-12"),
                    cfg.RKAP_TARGET_COL,
                ].item()
                self.assertGreaterEqual(target / base - 1, low - 1e-9)
                self.assertLessEqual(target / base - 1, high + 1e-9)

    def test_office_targets_add_up_to_the_area_target(self):
        area = self.tables[cfg.RKAP_TABLE]
        uko = self.tables[cfg.RKAP_UKO_TABLE]
        profile = self.tables[cfg.PROFILE_TABLE].set_index(cfg.OFFICE_KEY)
        self.assertEqual(
            list(uko.columns), [cfg.OFFICE_KEY, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL, cfg.RKAP_TARGET_COL]
        )
        keys = [cfg.AREA_COL, cfg.RKAP_INDICATOR_COL, cfg.RKAP_MONTH_COL]
        summed = (
            uko.assign(**{cfg.AREA_COL: uko[cfg.OFFICE_KEY].map(profile[cfg.AREA_COL])})
            .groupby(keys)[cfg.RKAP_TARGET_COL]
            .sum()
        )
        expected = area.set_index(keys)[cfg.RKAP_TARGET_COL]
        pd.testing.assert_series_equal(summed.sort_index(), expected.sort_index(), check_names=False)

    def test_offices_without_a_base_balance_get_no_target(self):
        uko = self.tables[cfg.RKAP_UKO_TABLE]
        profile = self.tables[cfg.PROFILE_TABLE]
        kantor_kas = set(profile.loc[profile["TIPE KANTOR"] == cfg.KANTOR_KAS, cfg.OFFICE_KEY])
        regional = set(profile.loc[profile["TIPE KANTOR"] == cfg.REGIONAL_OFFICE, cfg.OFFICE_KEY])
        self.assertFalse(set(uko.loc[uko[cfg.RKAP_INDICATOR_COL] == "TOTAL OS", cfg.OFFICE_KEY]) & kantor_kas)
        self.assertFalse(set(uko[cfg.OFFICE_KEY]) & regional)
        late = set(profile.loc[profile["TANGGAL_BUKA"] > "2025-01-01", cfg.OFFICE_KEY])
        in_2025 = set(uko.loc[uko[cfg.RKAP_MONTH_COL].str.startswith("2025-"), cfg.OFFICE_KEY])
        self.assertTrue(late)
        self.assertFalse(in_2025 & late)

    def test_split_by_office_is_proportional_and_exact(self):
        parts = split_by_office(1000, np.array([1.0, 2.0, 0.5]))
        self.assertEqual(int(parts.sum()), 1000)
        self.assertEqual(parts.tolist(), [285, 573, 142])

    def test_adding_the_rkap_stream_keeps_the_other_streams(self):
        before = np.random.SeedSequence(cfg.SEED).spawn(4)
        after = np.random.SeedSequence(cfg.SEED).spawn(5)
        for old, new in zip(before, after):
            self.assertEqual(old.generate_state(4).tolist(), new.generate_state(4).tolist())

    def test_all_validation_checks_pass(self):
        result = validate(self.tables, build_calendar())
        failed = [f"{c.name}: {c.detail}" for c in result.checks if not c.passed]
        self.assertEqual(failed, [])


class LayoutTest(unittest.TestCase):
    def test_long_and_wide_round_trip_keep_order_and_missing_values(self):
        wide = pd.DataFrame(
            {"Kode uker": ["9", "1"], "IND": ["x", "y"], "2025-01-01": [1.5, np.nan], "2025-01-02": [2.5, 4.0]}
        )
        long = to_long(wide)
        self.assertEqual(list(long.columns), ["Kode uker", "IND", cfg.DATE_COL, cfg.VALUE_COL])
        self.assertEqual(list(long["Kode uker"]), ["9", "9", "1", "1"])
        self.assertEqual(list(long[cfg.DATE_COL]), ["2025-01-01", "2025-01-02"] * 2)
        pd.testing.assert_frame_equal(to_wide(long), wide)

    def test_key_only_keeps_the_office_code_and_indicator(self):
        wide = pd.DataFrame({"Kode uker": ["1"], "NAMA_UKER": ["a"], "IND": ["x"], "2025-01-01": [1]})
        self.assertEqual(list(key_only(wide).columns), ["Kode uker", "IND", "2025-01-01"])

    def test_to_wide_leaves_tables_without_dates_alone(self):
        profile = pd.DataFrame({"Kode uker": ["1"], "SKENARIO": ["sehat"]})
        self.assertIs(to_wide(profile), profile)


if __name__ == "__main__":
    unittest.main()
