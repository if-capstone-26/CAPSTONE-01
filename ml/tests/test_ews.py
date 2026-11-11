"""Unit tests for the EWS rules. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

try:
    import arch  # noqa: F401
except ImportError:
    raise unittest.SkipTest("EWS tests need ml/requirements-ews.txt")

from ews.config import (  # noqa: E402
    CEILING_DAYS,
    CRITICAL,
    EWMA_LAMBDA,
    FORECAST_ALERT_PROBABILITY,
    INFO,
    METRICS,
    WARNING,
)
from ews.forecast import backtest, breach_probability, forecast_metric  # noqa: E402
from ews.messages import to_payload  # noqa: E402
from ews.rules import (  # noqa: E402
    Episode,
    band_episodes,
    ceiling_levels,
    drift_episodes,
    forecast_episodes,
    merge_duplicates,
    regime_levels,
    spans,
)
from ews.series import daily_flow  # noqa: E402
from ews.volatility import ewma_sigma, garch_variance, log_returns, rolling_sigma  # noqa: E402

BY_CODE = {metric.code: metric for metric in METRICS}
DAYS = pd.bdate_range("2025-01-01", periods=200)


def noisy_balance(seed: int = 1) -> pd.DataFrame:
    """Builds one office's balance with small random daily moves."""
    moves = np.random.default_rng(seed).normal(0, 0.002, len(DAYS))
    return pd.DataFrame({1001: 1e9 * np.exp(np.cumsum(moves))}, index=DAYS)


class VolatilityTest(unittest.TestCase):
    def test_ewma_follows_the_riskmetrics_recursion(self):
        returns = log_returns(noisy_balance())
        sigma = ewma_sigma(returns)[1001]
        day = 100
        expected = (
            EWMA_LAMBDA * sigma.iloc[day - 1] ** 2
            + (1 - EWMA_LAMBDA) * returns[1001].iloc[day - 1] ** 2
        )
        self.assertAlmostEqual(sigma.iloc[day] ** 2, expected)

    def test_volatility_on_day_t_ignores_day_t(self):
        levels = noisy_balance()
        shocked = levels.copy()
        shocked.iloc[150:] *= 0.9
        for estimator in (ewma_sigma, rolling_sigma):
            calm = estimator(log_returns(levels))[1001].iloc[150]
            hit = estimator(log_returns(shocked))[1001].iloc[150]
            self.assertAlmostEqual(calm, hit)

    def test_garch_skips_short_series(self):
        self.assertIsNone(garch_variance(log_returns(noisy_balance())[1001].iloc[:50]))

    def test_garch_returns_a_positive_variance(self):
        moves = np.random.default_rng(2).normal(0, 0.01, 400)
        variance = garch_variance(pd.Series(moves, index=pd.bdate_range("2024-01-01", periods=400)))
        self.assertIsNotNone(variance)
        self.assertTrue((variance > 0).all())


class BandTest(unittest.TestCase):
    def test_drop_alerts_only_for_higher_is_better(self):
        levels = noisy_balance()
        levels.iloc[150:] *= 0.95
        dropped = band_episodes(BY_CODE["dpk"], levels)
        self.assertIn((DAYS[150], CRITICAL), [(e.start, e.level) for e in dropped])
        self.assertNotIn(DAYS[150], [e.start for e in band_episodes(BY_CODE["cir"], levels)])

    def test_rise_alerts_only_for_lower_is_better(self):
        levels = noisy_balance()
        levels.iloc[150:] *= 1.05
        self.assertIn(DAYS[150], [e.start for e in band_episodes(BY_CODE["cir"], levels)])
        self.assertNotIn(DAYS[150], [e.start for e in band_episodes(BY_CODE["dpk"], levels)])

    def test_no_alert_before_warm_up(self):
        levels = noisy_balance()
        levels.iloc[20:] *= 0.5
        self.assertEqual(
            [e for e in band_episodes(BY_CODE["dpk"], levels) if e.start <= DAYS[29]], []
        )


class DriftTest(unittest.TestCase):
    def test_ceiling_needs_a_sustained_breach(self):
        values = np.full(len(DAYS), 0.03)
        values[50:50 + CEILING_DAYS - 1] = 0.04
        short = ceiling_levels(BY_CODE["cof"], pd.DataFrame({1001: values}, index=DAYS))
        self.assertEqual(short[1001].max(), 0)

        values[50:50 + CEILING_DAYS] = 0.04
        full = ceiling_levels(BY_CODE["cof"], pd.DataFrame({1001: values}, index=DAYS))
        self.assertEqual(full[1001].iloc[50 + CEILING_DAYS - 1], WARNING)

    def test_npl_grades_warning_then_critical(self):
        values = np.concatenate([np.full(50, 0.02), np.full(50, 0.04), np.full(100, 0.06)])
        episodes = drift_episodes(BY_CODE["npl"], pd.DataFrame({1001: values}, index=DAYS))
        self.assertEqual([e.level for e in episodes], [WARNING, CRITICAL])

    def test_slow_decline_alerts_where_the_band_stays_quiet(self):
        levels = pd.DataFrame({1001: 1e9 * np.exp(-0.002 * np.arange(len(DAYS)))}, index=DAYS)
        episodes = drift_episodes(BY_CODE["dpk"], levels)
        self.assertEqual(max(e.level for e in episodes), CRITICAL)
        self.assertGreater(episodes[0].peak_drop, 0.05)


class SpansTest(unittest.TestCase):
    def test_short_gap_merges(self):
        graded = np.array([2, 0, 0, 2, 0, 0, 0, 0, 2])
        self.assertEqual(spans(graded, merge_gap=2), [(0, 3, 2), (8, 8, 2)])

    def test_rise_in_level_opens_a_new_span(self):
        self.assertEqual(spans(np.array([2, 2, 3, 3]), merge_gap=5), [(0, 1, 2), (2, 3, 3)])

    def test_fall_in_level_stays_in_the_span(self):
        self.assertEqual(spans(np.array([3, 2, 2]), merge_gap=5), [(0, 2, 3)])


class RegimeTest(unittest.TestCase):
    def test_flags_variance_above_its_own_past(self):
        variance = pd.Series(np.r_[np.linspace(1, 2, 100), [10.0]])
        self.assertEqual(regime_levels(variance).iloc[-1], INFO)
        self.assertEqual(regime_levels(variance).iloc[:60].max(), 0)


class MergeTest(unittest.TestCase):
    def test_ckpn_band_is_dropped_when_coc_alerts_the_same_day(self):
        day = DAYS[100]
        coc = Episode(1001, "coc", "band", WARNING, day, day, 0.03)
        same_day = Episode(1001, "ckpn", "band", WARNING, day, day, 1e6)
        other_day = Episode(1001, "ckpn", "band", WARNING, DAYS[101], DAYS[101], 1e6)
        self.assertEqual(merge_duplicates([coc, same_day, other_day]), [coc, other_day])


class ForecastTest(unittest.TestCase):
    def frame(self, value: float) -> pd.DataFrame:
        return pd.DataFrame({1001: [value]}, index=DAYS[:1])

    def chance(self, code: str, level: float, trend: float) -> float:
        limit, variance = self.frame(0.035), self.frame(0.01**2)
        probability = breach_probability(
            BY_CODE[code], self.frame(level), limit, self.frame(trend), variance
        )
        return float(probability[1001].iloc[0])

    def test_level_on_the_limit_with_no_trend_is_a_coin_flip(self):
        self.assertAlmostEqual(self.chance("cof", 0.035, 0.0), 0.5)

    def test_chance_grows_as_the_ratio_nears_its_ceiling(self):
        self.assertLess(self.chance("cof", 0.033, 0.0), self.chance("cof", 0.0345, 0.0))

    def test_adverse_trend_raises_the_chance(self):
        self.assertGreater(self.chance("cof", 0.034, 0.01), self.chance("cof", 0.034, 0.0))

    def test_higher_is_better_counts_falling_below_the_limit(self):
        self.assertLess(self.chance("dpk", 0.036, 0.0), 0.5)
        self.assertGreater(self.chance("dpk", 0.034, 0.0), 0.5)

    def test_rising_ratio_warns_before_it_crosses(self):
        path = 0.03 * np.exp(0.0015 * np.arange(len(DAYS)))
        noise = np.random.default_rng(3).normal(0, 0.00005, len(DAYS))
        levels = pd.DataFrame({1001: path * np.exp(noise)}, index=DAYS)
        forecast = forecast_metric(BY_CODE["cof"], levels.iloc[:103])
        today = levels.index[102]
        self.assertFalse(forecast.breached.loc[today, 1001])
        episodes = forecast_episodes(BY_CODE["cof"], forecast)
        self.assertEqual([e.rule for e in episodes], ["forecast"])
        self.assertGreaterEqual(episodes[0].probability, FORECAST_ALERT_PROBABILITY)

    def test_no_forecast_alert_once_the_limit_is_already_breached(self):
        levels = pd.DataFrame({1001: np.full(len(DAYS), 0.05)}, index=DAYS)
        levels.iloc[:, 0] *= np.exp(np.random.default_rng(4).normal(0, 0.001, len(DAYS)))
        self.assertEqual(forecast_episodes(BY_CODE["cof"], forecast_metric(BY_CODE["cof"], levels)), [])

    def test_backtest_counts_only_crossings_from_inside_the_limit(self):
        days = DAYS[:4]
        forecast = type("F", (), {})()
        forecast.probability = pd.DataFrame({1001: [0.9, 0.1, 0.9, 0.9]}, index=days)
        forecast.breached = pd.DataFrame({1001: [False, True, True, False]}, index=days)
        score = backtest(forecast)
        self.assertEqual((score["warnings"], score["hits"], score["crossings"]), (1, 1, 1))
        self.assertEqual(score["precision"], 1.0)


class SeriesTest(unittest.TestCase):
    def test_daily_flow_handles_the_january_reset(self):
        days = pd.date_range("2025-12-30", "2026-01-02")
        ytd = pd.DataFrame({1001: [100.0, 110.0, 5.0, 12.0]}, index=days)
        self.assertEqual(daily_flow(ytd)[1001].tolist()[1:], [10.0, 5.0, 7.0])


class PayloadTest(unittest.TestCase):
    def test_band_payload_is_indonesian_and_json_ready(self):
        day = pd.Timestamp("2026-10-06")
        payload = to_payload(
            Episode(1001, "dpk", "band", CRITICAL, day, day, 1e9, 3.25, 0.005, 0.004), day
        )
        self.assertEqual(payload["ukoCode"], "1001")
        self.assertEqual(payload["severity"], "critical")
        self.assertEqual(payload["title"], "DPK IWS turun tajam: terdeteksi 6 Okt")
        self.assertIn("3,2σ", payload["description"])

    def test_drift_payload_states_the_limit(self):
        day = pd.Timestamp("2026-10-06")
        payload = to_payload(
            Episode(1001, "cir", "drift", WARNING, day, day, 0.582, limit=0.55), day
        )
        self.assertEqual(payload["title"], "CIR 58,2% melewati batas 55,0%")

    def test_alert_is_active_only_when_it_holds_on_the_run_date(self):
        day = pd.Timestamp("2026-10-06")
        episode = Episode(1001, "dpk", "band", WARNING, day, day, 1e9, 2.5, 0.005, 0.004)
        self.assertTrue(to_payload(episode, day)["isActive"])
        self.assertFalse(to_payload(episode, day + pd.Timedelta(days=1))["isActive"])

    def test_history_payload_compares_with_the_12_month_mean(self):
        day = pd.Timestamp("2026-10-06")
        balance = Episode(1001, "dpk_nws", "history", WARNING, day, day, 9e8, 1.4, mean=1e9)
        ratio = Episode(1001, "npl", "history", CRITICAL, day, day, 0.041, 2.3, mean=0.032)
        self.assertEqual(to_payload(balance, day)["title"], "DPK NWS 10,0% di bawah rata-rata 12 bulan")
        self.assertEqual(to_payload(balance, day)["rule"], "history")
        self.assertEqual(
            to_payload(ratio, day)["title"], "NPL 4,1% di atas rata-rata 12 bulan 3,2%"
        )
        self.assertIn("2,3σ", to_payload(ratio, day)["description"])

    def test_forecast_payload_states_the_chance(self):
        day = pd.Timestamp("2026-10-06")
        ratio = Episode(1001, "cof", "forecast", WARNING, day, day, 0.035, limit=0.035, probability=0.7)
        balance = Episode(1001, "dpk", "forecast", WARNING, day, day, 1e9, peak_drop=0.05, probability=0.6)
        self.assertEqual(
            to_payload(ratio, day)["title"], "CoF berpotensi melewati batas 3,5% (peluang 70%)"
        )
        self.assertEqual(
            to_payload(balance, day)["title"],
            "DPK IWS berpotensi turun lebih dari 5% dari puncak (peluang 60%)",
        )


if __name__ == "__main__":
    unittest.main()
