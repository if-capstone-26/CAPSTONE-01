"""Boundary tests for the EWS thresholds. Run from the repo root: python -m unittest discover -s ml/tests

These pin the configured limits and check each rule on both sides of them, so a changed
threshold or comparison (> versus >=) fails CI instead of silently shifting the alerts.
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

try:
    import arch  # noqa: F401
except ImportError:
    raise unittest.SkipTest("EWS tests need ml/requirements-ews.txt")

from ews.config import (  # noqa: E402
    BAND_CRITICAL,
    BAND_WARNING,
    CEILING_DAYS,
    CRITICAL,
    FORECAST_ALERT_PROBABILITY,
    HISTORY_CRITICAL,
    HISTORY_DAYS,
    HISTORY_MIN_OBS,
    HISTORY_WARNING,
    METRICS,
    PEAK_SMOOTHING_DAYS,
    PEAK_WINDOW,
    WARNING,
)
from ews.forecast import Forecast  # noqa: E402
from ews.rules import (  # noqa: E402
    band_levels,
    ceiling_levels,
    forecast_episodes,
    history_episodes,
    history_levels,
    peak_drop,
    peak_drop_levels,
)

BY_CODE = {metric.code: metric for metric in METRICS}
DAYS = pd.bdate_range("2025-01-01", periods=200)
CEILING_METRICS = [metric for metric in METRICS if metric.ceiling_warning is not None]
PEAK_METRICS = [metric for metric in METRICS if metric.peak_drop_warning is not None]

# Business limits agreed for the dashboard. Changing one must be a deliberate edit here too.
# historical=True marks the growth and risk metrics of the spec "4. EWS Calculations".
GROWTH_DROP = {"peak_drop_warning": 0.05, "peak_drop_critical": 0.10}
EXPECTED_LIMITS = {
    "dpk": {"higher_is_better": True, "historical": True, **GROWTH_DROP},
    "dpk_nws": {"higher_is_better": True, "historical": True, **GROWTH_DROP},
    "kredit": {"higher_is_better": True, "historical": True, **GROWTH_DROP},
    "npl": {
        "higher_is_better": False, "historical": True,
        "ceiling_warning": 0.035, "ceiling_critical": 0.05,
    },
    "kol2": {"higher_is_better": False, "historical": True, "ceiling_warning": 0.065},
    "cof": {"higher_is_better": False, "ceiling_warning": 0.035},
    "coc": {"higher_is_better": False, "ceiling_warning": 0.035},
    "cir": {"higher_is_better": False, "ceiling_warning": 0.55},
    "ckpn": {"higher_is_better": False},
}
LIMIT_FIELDS = ("ceiling_warning", "ceiling_critical", "peak_drop_warning", "peak_drop_critical")
NUDGE = 1e-6


def ratio_frame(values: np.ndarray) -> pd.DataFrame:
    return pd.DataFrame({1001: values}, index=DAYS)


def sustained(value: float, days: int, base: float = 0.0) -> pd.DataFrame:
    """A ratio sitting at `base`, then at `value` for `days` days starting on day 50."""
    values = np.full(len(DAYS), base)
    values[50:50 + days] = value
    return ratio_frame(values)


class ConfigTest(unittest.TestCase):
    def test_metric_catalogue_matches_the_agreed_limits(self):
        self.assertEqual(sorted(BY_CODE), sorted(EXPECTED_LIMITS))
        for code, expected in EXPECTED_LIMITS.items():
            metric = BY_CODE[code]
            with self.subTest(metric=code):
                self.assertEqual(metric.higher_is_better, expected["higher_is_better"])
                self.assertEqual(metric.historical, expected.get("historical", False))
                for field in LIMIT_FIELDS:
                    self.assertEqual(getattr(metric, field), expected.get(field), field)

    def test_rule_parameters_match_the_agreed_values(self):
        self.assertEqual((BAND_WARNING, BAND_CRITICAL), (2.0, 3.0))
        self.assertEqual(CEILING_DAYS, 10)
        self.assertEqual((PEAK_SMOOTHING_DAYS, PEAK_WINDOW), (20, 60))
        self.assertEqual(FORECAST_ALERT_PROBABILITY, 0.5)
        self.assertEqual((HISTORY_WARNING, HISTORY_CRITICAL), (1.0, 2.0))
        self.assertEqual(HISTORY_DAYS, 365)
        self.assertLess(BAND_WARNING, BAND_CRITICAL)

    def test_limits_are_fractions_and_warning_comes_before_critical(self):
        for metric in METRICS:
            with self.subTest(metric=metric.code):
                for field in LIMIT_FIELDS:
                    value = getattr(metric, field)
                    if value is not None:
                        self.assertGreater(value, 0)
                        self.assertLess(value, 1)
                if metric.ceiling_critical is not None:
                    self.assertLess(metric.ceiling_warning, metric.ceiling_critical)
                if metric.peak_drop_critical is not None:
                    self.assertLess(metric.peak_drop_warning, metric.peak_drop_critical)

    def test_each_metric_has_at_most_one_drift_rule(self):
        for metric in METRICS:
            with self.subTest(metric=metric.code):
                self.assertFalse(
                    metric.ceiling_warning is not None and metric.peak_drop_warning is not None
                )
                if metric.ceiling_warning is not None:
                    self.assertFalse(metric.higher_is_better)
                if metric.peak_drop_warning is not None:
                    self.assertTrue(metric.higher_is_better)


class CeilingBoundaryTest(unittest.TestCase):
    def test_ratio_exactly_on_the_warning_limit_does_not_alert(self):
        for metric in CEILING_METRICS:
            with self.subTest(metric=metric.code):
                graded = ceiling_levels(metric, sustained(metric.ceiling_warning, 60))
                self.assertEqual(graded[1001].max(), 0)

    def test_ratio_just_below_the_warning_limit_does_not_alert(self):
        for metric in CEILING_METRICS:
            with self.subTest(metric=metric.code):
                graded = ceiling_levels(metric, sustained(metric.ceiling_warning - NUDGE, 60))
                self.assertEqual(graded[1001].max(), 0)

    def test_ratio_just_above_the_warning_limit_alerts_after_the_full_window(self):
        for metric in CEILING_METRICS:
            with self.subTest(metric=metric.code):
                above = metric.ceiling_warning + NUDGE
                short = ceiling_levels(metric, sustained(above, CEILING_DAYS - 1))
                self.assertEqual(short[1001].max(), 0)

                full = ceiling_levels(metric, sustained(above, CEILING_DAYS))[1001]
                self.assertEqual(full.iloc[50 + CEILING_DAYS - 2], 0)
                self.assertEqual(full.iloc[50 + CEILING_DAYS - 1], WARNING)
                self.assertEqual(full.iloc[50 + CEILING_DAYS], 0)

    def test_one_day_back_inside_the_limit_restarts_the_count(self):
        metric = BY_CODE["npl"]
        values = np.zeros(len(DAYS))
        values[50:50 + 2 * CEILING_DAYS] = metric.ceiling_warning + 0.005
        values[50 + CEILING_DAYS - 1] = metric.ceiling_warning
        graded = ceiling_levels(metric, ratio_frame(values))[1001]
        self.assertEqual(graded.iloc[50:50 + 2 * CEILING_DAYS - 1].max(), 0)
        self.assertEqual(graded.iloc[50 + 2 * CEILING_DAYS - 1], WARNING)

    def test_critical_limit_is_strict_too(self):
        metric = BY_CODE["npl"]
        on_limit = ceiling_levels(metric, sustained(metric.ceiling_critical, 60))[1001]
        self.assertEqual(on_limit.max(), WARNING)

        above = ceiling_levels(metric, sustained(metric.ceiling_critical + NUDGE, 60))[1001]
        self.assertEqual(above.max(), CRITICAL)

    def test_metrics_without_a_critical_limit_never_go_critical(self):
        for metric in CEILING_METRICS:
            if metric.ceiling_critical is not None:
                continue
            with self.subTest(metric=metric.code):
                graded = ceiling_levels(metric, sustained(0.99, 60))
                self.assertEqual(graded[1001].max(), WARNING)


class PeakDropBoundaryTest(unittest.TestCase):
    def grade(self, metric, drop: float) -> int:
        return int(peak_drop_levels(metric, pd.DataFrame({1001: [drop]}))[1001].iloc[0])

    def test_drop_grades_on_both_sides_of_each_limit(self):
        for metric in PEAK_METRICS:
            warning, critical = metric.peak_drop_warning, metric.peak_drop_critical
            cases = [
                (warning - NUDGE, 0),
                (warning, 0),
                (warning + NUDGE, WARNING),
                (critical, WARNING),
                (critical + NUDGE, CRITICAL),
            ]
            for drop, expected in cases:
                with self.subTest(metric=metric.code, drop=drop):
                    self.assertEqual(self.grade(metric, drop), expected)

    def test_step_down_in_balance_is_graded_by_its_size(self):
        step_day = 120
        settled = step_day + PEAK_SMOOTHING_DAYS
        for metric in PEAK_METRICS:
            for kept, expected in ((0.96, 0), (0.93, WARNING), (0.88, CRITICAL)):
                with self.subTest(metric=metric.code, kept=kept):
                    values = np.full(len(DAYS), 1e9)
                    values[step_day:] *= kept
                    drop = peak_drop(ratio_frame(values))
                    self.assertAlmostEqual(drop[1001].iloc[settled], 1 - kept)
                    graded = peak_drop_levels(metric, drop)[1001]
                    self.assertEqual(graded.iloc[settled], expected)


class BandBoundaryTest(unittest.TestCase):
    """Feeds exact returns and sigmas so z-scores land precisely on the limits."""

    SIGMA = 0.5

    def grade(self, metric, move: float, rolling_sigma: float = SIGMA) -> int:
        returns = pd.DataFrame({1001: np.zeros(len(DAYS))}, index=DAYS)
        returns.iloc[100, 0] = move
        ewma = pd.DataFrame({1001: np.full(len(DAYS), self.SIGMA)}, index=DAYS)
        rolling = pd.DataFrame({1001: np.full(len(DAYS), rolling_sigma)}, index=DAYS)
        with (
            mock.patch("ews.rules.log_returns", return_value=returns),
            mock.patch("ews.rules.ewma_sigma", return_value=ewma),
            mock.patch("ews.rules.rolling_sigma", return_value=rolling),
        ):
            graded, *_ = band_levels(metric, returns)
        return int(graded[1001].iloc[100])

    def test_adverse_z_score_grades_on_both_sides_of_each_limit(self):
        cases = [
            (BAND_WARNING - 0.25, 0),
            (BAND_WARNING, WARNING),
            (BAND_CRITICAL - 0.25, WARNING),
            (BAND_CRITICAL, CRITICAL),
            (BAND_CRITICAL + 1.0, CRITICAL),
        ]
        for metric_code, sign in (("dpk", -1), ("cir", 1)):
            for z_score, expected in cases:
                with self.subTest(metric=metric_code, z=z_score):
                    move = sign * z_score * self.SIGMA
                    self.assertEqual(self.grade(BY_CODE[metric_code], move), expected)

    def test_favourable_moves_never_alert(self):
        self.assertEqual(self.grade(BY_CODE["dpk"], BAND_CRITICAL * 2 * self.SIGMA), 0)
        self.assertEqual(self.grade(BY_CODE["cir"], -BAND_CRITICAL * 2 * self.SIGMA), 0)

    def test_both_volatility_estimates_must_agree(self):
        move = -BAND_CRITICAL * self.SIGMA
        self.assertEqual(self.grade(BY_CODE["dpk"], move), CRITICAL)
        self.assertEqual(self.grade(BY_CODE["dpk"], move, rolling_sigma=2 * self.SIGMA), 0)


class HistoryBoundaryTest(unittest.TestCase):
    """OUT-OF-SPEC for BAB 3 (open question Q0): the 12-month μ ± σ rule comes from FSD §4.2.

    A value alternating around 1.0 by ±0.1 has μ = 1.0 and σ ≈ 0.1 over the previous 12 months.
    """

    YEAR = pd.bdate_range("2025-01-01", periods=400)
    TODAY = 300

    def history(self) -> tuple[float, float]:
        past = np.where(np.arange(len(self.YEAR)) % 2 == 0, 1.1, 0.9)
        frame = pd.Series(past, index=self.YEAR)
        window = frame.iloc[: self.TODAY].loc[self.YEAR[self.TODAY - 1] - pd.Timedelta(days=HISTORY_DAYS - 1):]
        return float(window.mean()), float(window.std())

    def grade(self, metric, z_score: float) -> int:
        mean, sigma = self.history()
        sign = -1 if metric.higher_is_better else 1
        values = np.where(np.arange(len(self.YEAR)) % 2 == 0, 1.1, 0.9)
        values[self.TODAY] = mean + sign * z_score * sigma
        graded, *_ = history_levels(metric, pd.DataFrame({1001: values}, index=self.YEAR))
        return int(graded[1001].iloc[self.TODAY])

    def test_adverse_deviation_grades_on_both_sides_of_each_limit(self):
        cases = [
            (0.0, 0),
            (HISTORY_WARNING - 0.01, 0),
            (HISTORY_WARNING + 1e-9, WARNING),
            (HISTORY_CRITICAL - 0.01, WARNING),
            (HISTORY_CRITICAL + 1e-9, CRITICAL),
        ]
        for code in ("dpk_nws", "npl"):
            for z_score, expected in cases:
                with self.subTest(metric=code, z=z_score):
                    self.assertEqual(self.grade(BY_CODE[code], z_score), expected)

    def test_favourable_deviation_never_alerts(self):
        for code in ("dpk", "kol2"):
            with self.subTest(metric=code):
                self.assertEqual(self.grade(BY_CODE[code], -3 * HISTORY_CRITICAL), 0)

    def test_status_shows_the_latest_level_not_the_worst(self):
        mean, sigma = self.history()
        values = np.where(np.arange(len(self.YEAR)) % 2 == 0, 1.1, 0.9)
        values[self.TODAY] = mean - 2.5 * sigma
        values[self.TODAY + 1] = mean - 1.5 * sigma
        frame = pd.DataFrame({1001: values[: self.TODAY + 2]}, index=self.YEAR[: self.TODAY + 2])
        latest = history_episodes(BY_CODE["dpk"], frame)[-1]
        self.assertEqual((latest.start, latest.end), (frame.index[-2], frame.index[-1]))
        self.assertEqual(latest.level, WARNING)

    def test_today_is_not_part_of_its_own_history(self):
        values = np.ones(len(self.YEAR))
        values[self.TODAY] = 0.5
        _, _, mean = history_levels(BY_CODE["dpk"], pd.DataFrame({1001: values}, index=self.YEAR))
        self.assertEqual(mean[1001].iloc[self.TODAY], 1.0)

    def test_no_status_before_enough_history(self):
        values = np.linspace(1.0, 0.5, len(self.YEAR))
        graded, *_ = history_levels(BY_CODE["dpk"], pd.DataFrame({1001: values}, index=self.YEAR))
        # A steady decline sits about sqrt(3) σ below its trailing mean, so it is graded as a warning.
        self.assertEqual(graded[1001].iloc[:HISTORY_MIN_OBS].max(), 0)
        self.assertEqual(graded[1001].iloc[HISTORY_MIN_OBS], WARNING)


class ForecastThresholdTest(unittest.TestCase):
    def forecast(self, chance: float, breached: bool) -> Forecast:
        day = DAYS[-1:]
        return Forecast(
            probability=pd.DataFrame({1001: [chance]}, index=day),
            breached=pd.DataFrame({1001: [breached]}, index=day),
            limit=pd.DataFrame({1001: [0.035]}, index=day),
            fitted=1,
            failed=0,
        )

    def test_alert_probability_is_inclusive(self):
        metric = BY_CODE["npl"]
        below = forecast_episodes(metric, self.forecast(FORECAST_ALERT_PROBABILITY - NUDGE, False))
        self.assertEqual(below, [])

        on_limit = forecast_episodes(metric, self.forecast(FORECAST_ALERT_PROBABILITY, False))
        self.assertEqual([episode.level for episode in on_limit], [WARNING])

    def test_no_forecast_alert_for_an_office_already_past_the_limit(self):
        self.assertEqual(forecast_episodes(BY_CODE["npl"], self.forecast(0.99, True)), [])


if __name__ == "__main__":
    unittest.main()
