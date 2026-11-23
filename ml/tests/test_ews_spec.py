"""BAB 3 (Working Sprint) conformance tests for the EWS rules A-D.

Run from the repo root: python -m unittest discover -s ml/tests

Cases are table rows of (input, expected, reason, ref). The ref names the working interpretation
(W1-W7), the BAB 3 rule (A-D) or the open question (Qn) behind the expectation, so a failing row
points at the spec line it checks. The limits are written out from BAB 3 instead of read from
ews.config, so the spec stays the reference.

Rules beyond BAB 3 (the 12-month `history` rule and DPK NWS, open question Q0) are never asserted
absent: each test looks for the alert it expects instead of comparing whole alert lists.

Where the engine differs from the spec, the spec test is skipped with a MISMATCH or TODO reason and
the current behaviour is pinned in an OUT-OF-SPEC class, so a fix shows up in both places.
"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from typing import NamedTuple
from unittest import mock

import numpy as np
import pandas as pd

ML_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ML_ROOT / "scripts"))

try:
    import arch  # noqa: F401
except ImportError:
    raise unittest.SkipTest("EWS tests need ml/requirements-ews.txt")

from ews.config import CRITICAL, INFO, METRICS, WARNING  # noqa: E402
from ews.forecast import Forecast, breach_probability  # noqa: E402
from ews.rules import (  # noqa: E402
    band_levels,
    ceiling_levels,
    detect,
    drift_episodes,
    forecast_episodes,
    peak_drop,
    peak_drop_levels,
    regime_episodes,
    regime_levels,
)
from ews.series import build_series  # noqa: E402

BY_CODE = {metric.code: metric for metric in METRICS}
DAYS = pd.bdate_range("2025-01-01", periods=200)
NUDGE = 1e-6

# BAB 3 "Parameter tetap".
SPEC_CEILINGS = {"npl": 0.035, "kol2": 0.065, "cof": 0.035, "coc": 0.035, "cir": 0.55}
# BAB 3 metric groups; W5 sets the adverse direction: growth falls, risk and costs rise.
GROWTH = ("dpk", "kredit")
RISK = ("npl", "kol2")
COSTS = ("cof", "coc", "cir", "ckpn")
BAB3_RULES = {"band", "drift", "regime", "forecast"}

# BAB 3 example: UNIT Medan 1 1 2 "data 31 Okt 2026"; 31 Oct is a Saturday, so the last data day is 30 Oct.
MEDAN_CODE = 1005
AS_OF = pd.Timestamp("2026-10-30")


class Case(NamedTuple):
    input: object
    expected: object
    reason: str
    ref: str


def check_table(test: unittest.TestCase, cases: list[Case], observe) -> None:
    """Asserts every row of a case table, one subtest per row."""
    for case in cases:
        with test.subTest(input=case.input, reason=case.reason, ref=case.ref):
            test.assertEqual(observe(case.input), case.expected)


def frame(values, index: pd.DatetimeIndex = DAYS, office: int = 1001) -> pd.DataFrame:
    values = np.asarray(values, dtype=float)
    return pd.DataFrame({office: values}, index=index[: len(values)])


def sustained(value: float, days: int, base: float = 0.0, start: int = 50) -> pd.DataFrame:
    """A ratio at `base`, then at `value` for `days` business days from row `start`."""
    values = np.full(len(DAYS), base)
    values[start : start + days] = value
    return frame(values)


def ceiling_worst(code: str, levels: pd.DataFrame) -> int:
    return int(ceiling_levels(BY_CODE[code], levels).iloc[:, 0].max())


def band_grade(code: str, z_score: float, ewma: float = 0.5, rolling: float = 0.5, adverse: bool = True) -> int:
    """Grades one move of `z_score` x 0.5 on row 100, with both volatility estimates fixed.

    The direction comes from the BAB 3 groups, not from ews.config, so a wrong polarity fails.
    """
    sign = -1 if code in GROWTH else 1
    if not adverse:
        sign = -sign
    returns = frame(np.zeros(len(DAYS)))
    returns.iloc[100, 0] = sign * z_score * 0.5
    with (
        mock.patch("ews.rules.log_returns", return_value=returns),
        mock.patch("ews.rules.ewma_sigma", return_value=frame(np.full(len(DAYS), ewma))),
        mock.patch("ews.rules.rolling_sigma", return_value=frame(np.full(len(DAYS), rolling))),
    ):
        graded, *_ = band_levels(BY_CODE[code], returns)
    return int(graded.iloc[100, 0])


STEP_DAY = 120
SETTLED_DAY = STEP_DAY + 20  # the 20-day average holds only post-step values from here


def step_down(code: str, kept: float) -> tuple[float, int]:
    """Drops a flat balance to `kept` of itself and returns the drop and level once the MA20 settles."""
    values = np.full(len(DAYS), 1e9)
    values[STEP_DAY:] *= kept
    drop = peak_drop(frame(values))
    return float(drop.iloc[SETTLED_DAY, 0]), int(peak_drop_levels(BY_CODE[code], drop).iloc[SETTLED_DAY, 0])


def one_day_forecast(chance: float, breached: bool = False) -> Forecast:
    day = DAYS[-1:]
    return Forecast(
        probability=pd.DataFrame({1001: [chance]}, index=day),
        breached=pd.DataFrame({1001: [breached]}, index=day),
        limit=pd.DataFrame({1001: [0.035]}, index=day),
        fitted=1,
        failed=0,
    )


def medan_series() -> dict[str, pd.DataFrame]:
    """The BAB 3 Medan example reduced to step changes, on a Monday-to-Friday calendar.

    Every metric is flat apart from at most one step, so no move ever meets a non-zero σ and the
    band rule stays quiet. The steps are dated so the drift rule confirms on the document's dates.
    """
    days = pd.bdate_range("2025-01-01", AS_OF)

    def flat(value: float) -> pd.DataFrame:
        return frame(np.full(len(days), value), index=days, office=MEDAN_CODE)

    def step(before: float, after: float, on: str) -> pd.DataFrame:
        levels = flat(before)
        levels.loc[pd.Timestamp(on) :, MEDAN_CODE] = after
        return levels

    series = {code: flat(0.01) for code in BY_CODE}
    series.update(
        dpk=step(1e12, 0.933e12, "2026-09-22"),  # MA20 6.7% under its peak; past 5% from 12 Oct
        kredit=flat(8e11),
        npl=flat(0.028),
        kol2=step(0.060, 0.084, "2026-09-01"),  # above 6.5% for 10 business days on 14 Sep
        coc=step(0.025, 0.059, "2026-10-06"),  # above 3.5% for 10 business days on 19 Oct
        ckpn=flat(1e9),
    )
    return series


FIXTURE_DAYS = pd.date_range("2026-03-30", "2026-05-29")
FIXTURE_OFFICES = pd.Index([1, 2, 3, 4])


def fixture_tables(npl_ratio: np.ndarray) -> dict[str, pd.DataFrame]:
    """Calendar-day tables in the ml/data layout for four offices.

    Office 1 is normal and carries `npl_ratio`; office 2 lends nothing; office 3 holds zero DPK IWS
    and negative DPK NWS; office 4 pays more interest than it earns.
    """
    n = len(FIXTURE_DAYS)

    def const(*values: float) -> pd.DataFrame:
        return pd.DataFrame({o: np.full(n, v) for o, v in zip(FIXTURE_OFFICES, values)}, index=FIXTURE_DAYS)

    def ytd(*per_day: float) -> pd.DataFrame:
        accrued = np.arange(1, n + 1, dtype=float)
        return pd.DataFrame({o: v * accrued for o, v in zip(FIXTURE_OFFICES, per_day)}, index=FIXTURE_DAYS)

    loans = const(1e12, 0.0, 1e12, 1e12)
    npl = loans * 0.02
    npl[1] = npl_ratio * 1e12
    return {
        "dpk/dpk_dpk_iws_harian.csv": const(1e12, 1e12, 0.0, 1e12),
        "dpk/dpk_dpk_nws_harian.csv": const(5e11, 5e11, -5e11, 5e11),
        "loan/loan_os_total_harian.csv": loans,
        "loan/loan_npl_total_harian.csv": npl,
        "loan/loan_kol2_total_harian.csv": loans * 0.03,
        "finance/finance_beban_bunga_harian.csv": ytd(1e8, 1e8, 1e8, 1e8),
        "finance/finance_beban_ckpn_harian.csv": ytd(1e8, 1e8, 1e8, 1e8),
        "finance/finance_beban_nonbunga_harian.csv": ytd(1e8, 1e8, 1e8, 1e8),
        "finance/finance_pendapatan_bunga_harian.csv": ytd(3e8, 3e8, 3e8, 0.5e8),
    }


def build_fixture(npl_ratio: np.ndarray) -> dict[str, pd.DataFrame]:
    """Writes the fixture as long CSVs (one row per office and day) and loads it through build_series."""
    with tempfile.TemporaryDirectory() as tmp:
        for relative, table in fixture_tables(npl_ratio).items():
            path = Path(tmp) / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            long = table.rename_axis(index="TANGGAL", columns="Kode uker").stack(future_stack=True).rename("NILAI").reset_index()
            long["TANGGAL"] = long["TANGGAL"].dt.strftime("%Y-%m-%d")
            long.sort_values(["Kode uker", "TANGGAL"], kind="stable")[["Kode uker", "TANGGAL", "NILAI"]].to_csv(
                path, index=False
            )
        return build_series(Path(tmp), FIXTURE_OFFICES)


class VolatilityBandSpecTest(unittest.TestCase):
    """A: daily log return against EWMA and 30-day σ; both must agree on the adverse move (W5)."""

    BOUNDARY = [
        Case(1.99, 0, "just below 2σ", "W5"),
        Case(2.00, WARNING, "2σ is inclusive", "W5"),
        Case(2.01, WARNING, "just above 2σ", "W5"),
        Case(2.99, WARNING, "just below 3σ", "W5"),
        Case(3.00, CRITICAL, "3σ is inclusive", "W5"),
        Case(3.01, CRITICAL, "just above 3σ", "W5"),
    ]

    def test_adverse_move_grades_on_both_sides_of_2_and_3_sigma(self):
        for code in GROWTH + RISK + COSTS:
            with self.subTest(metric=code):
                check_table(self, self.BOUNDARY, lambda z, code=code: band_grade(code, z))

    def test_both_indicators_must_pass(self):
        cases = [
            Case((0.5, 0.5), CRITICAL, "both indicators see 3σ", "A"),
            Case((0.5, 1.0), 0, "EWMA sees 3σ, rolling σ only 1.5σ", "A"),
            Case((1.0, 0.5), 0, "rolling σ sees 3σ, EWMA only 1.5σ", "A"),
            Case((0.5, 0.75), WARNING, "the weaker indicator (2σ) sets the level", "A"),
        ]
        for code in ("dpk", "npl", "cir"):
            with self.subTest(metric=code):
                check_table(
                    self, cases, lambda s, code=code: band_grade(code, 3.0, ewma=s[0], rolling=s[1])
                )

    def test_favourable_move_never_alerts(self):
        for code in GROWTH + RISK + COSTS:
            with self.subTest(metric=code, ref="W5"):
                self.assertEqual(band_grade(code, 5.0, adverse=False), 0)


class SlowDriftCeilingSpecTest(unittest.TestCase):
    """B(i): a ratio strictly above its ceiling for 10 business days in a row (W2)."""

    def test_each_ceiling_needs_ten_business_days_strictly_above(self):
        for code, limit in SPEC_CEILINGS.items():
            cases = [
                Case((limit, 60), 0, "on the ceiling is not above it", "W2"),
                Case((limit - NUDGE, 60), 0, "just below the ceiling", "W2"),
                Case((limit + NUDGE, 9), 0, "9 business days above are not enough", "W2"),
                Case((limit + NUDGE, 10), WARNING, "10 business days above give a warning", "W2"),
            ]
            with self.subTest(metric=code):
                check_table(self, cases, lambda c, code=code: ceiling_worst(code, sustained(*c)))

    def test_warning_starts_on_the_tenth_business_day(self):
        for code, limit in SPEC_CEILINGS.items():
            graded = ceiling_levels(BY_CODE[code], sustained(limit + NUDGE, 15)).iloc[:, 0]
            with self.subTest(metric=code, ref="W2"):
                self.assertEqual(graded.iloc[58], 0)
                self.assertEqual(graded.iloc[59], WARNING)

    def test_one_day_on_the_ceiling_restarts_the_count(self):
        for code, limit in SPEC_CEILINGS.items():
            values = np.zeros(len(DAYS))
            values[50:70] = limit + NUDGE
            values[55] = limit  # on the ceiling: not above it, so the count restarts on day 56
            graded = ceiling_levels(BY_CODE[code], frame(values)).iloc[:, 0]
            with self.subTest(metric=code, ref="W2"):
                self.assertEqual(graded.iloc[:65].max(), 0)
                self.assertEqual(graded.iloc[65], WARNING)


class BusinessDaySpecTest(unittest.TestCase):
    """W2: weekends and bank holidays are skipped without breaking a ceiling streak."""

    def test_closed_days_are_dropped_and_do_not_break_the_count(self):
        days = FIXTURE_DAYS
        holidays = pd.to_datetime(["2026-05-14", "2026-05-15", "2026-05-27", "2026-05-28"])
        closed = (days.weekday >= 5) | days.isin(holidays)
        ratio = np.full(len(days), 0.02)
        # Above the 3.5% NPL ceiling on every open day from Monday 4 May, below it on closed days.
        ratio[(days >= "2026-05-04") & ~closed] = 0.04
        npl = build_fixture(ratio)["npl"][[1]]

        self.assertFalse((npl.index.weekday >= 5).any())
        self.assertFalse(npl.index.isin(holidays).any())
        graded = ceiling_levels(BY_CODE["npl"], npl).iloc[:, 0]
        # 4-8, 11-13, 18 and 19 May are the 10 business days; 14-15 May are holidays.
        self.assertEqual(graded.index[graded == WARNING][0], pd.Timestamp("2026-05-19"))


class NplSpecTest(unittest.TestCase):
    """B: NPL warns above 3.5% after 10 business days; Critical strictly above 5% (W4, Q3)."""

    def test_npl_grades_around_3_5_and_5_percent(self):
        cases = [
            Case((0.0499, 10), WARNING, "4.99% is a warning, not critical", "W4"),
            Case((0.0500, 10), WARNING, "exactly 5% is not above 5%", "W4"),
            Case((0.0501, 10), CRITICAL, "5.01% for 10 days is critical", "W4"),
            Case((0.0400, 9), 0, "between 3.5% and 5%: 9 business days are not enough", "W4"),
            Case((0.0400, 10), WARNING, "between 3.5% and 5%: warning after 10 business days", "W4"),
        ]
        check_table(self, cases, lambda c: ceiling_worst("npl", sustained(*c)))

    @unittest.skip(
        "MISMATCH W4 (Q3): the engine needs 10 business days above 5% before Critical; "
        "current behaviour pinned in OutOfSpecNplCriticalTest"
    )
    def test_npl_above_5_percent_is_critical_on_the_first_day(self):
        def grade(base: float) -> int:
            values = np.full(len(DAYS), base)
            values[100] = 0.0501
            return int(ceiling_levels(BY_CODE["npl"], frame(values)).iloc[100, 0])

        cases = [
            Case(0.02, CRITICAL, "first day above 5% after a normal NPL", "W4"),
            Case(0.04, CRITICAL, "first day above 5% during a warning streak", "W4"),
        ]
        check_table(self, cases, grade)


class DriftSeveritySpecTest(unittest.TestCase):
    """Q10: an active drift alert shows the level of its latest day (decision for #46)."""

    @unittest.skip(
        "MISMATCH Q10: the engine keeps the worst level of the episode; "
        "current behaviour pinned in OutOfSpecDriftSeverityTest"
    )
    def test_drift_alert_shows_the_level_of_its_latest_day(self):
        values = np.full(len(DAYS), 0.02)
        values[50:70] = 0.0501
        values[70:] = 0.04
        (latest,) = [e for e in drift_episodes(BY_CODE["npl"], frame(values)) if e.end == DAYS[-1]]
        self.assertEqual((latest.level, latest.limit), (WARNING, 0.035))


class PeakDropSpecTest(unittest.TestCase):
    """B(ii): MA20 of DPK and Kredit against its 60-day peak; > 5% warning, > 10% critical (W3)."""

    def test_drop_grades_on_both_sides_of_5_and_10_percent(self):
        cases = [
            Case(0.049, 0, "4.9% is within the limit", "W3"),
            Case(0.050, 0, "exactly 5% is not more than 5%", "W3"),
            Case(0.051, WARNING, "5.1% is a warning", "W3"),
            Case(0.099, WARNING, "9.9% is a warning", "W3"),
            Case(0.100, WARNING, "exactly 10% is still a warning", "W3"),
            Case(0.101, CRITICAL, "10.1% is critical", "W3"),
        ]

        def grade(code: str, drop: float) -> int:
            return int(peak_drop_levels(BY_CODE[code], pd.DataFrame({1001: [drop]})).iloc[0, 0])

        for code in GROWTH:
            with self.subTest(metric=code):
                check_table(self, cases, lambda drop, code=code: grade(code, drop))

    def test_step_down_is_measured_from_the_ma20_against_its_60_day_peak(self):
        cases = [
            Case(0.951, 0, "balance 4.9% lower", "W3"),
            Case(0.949, WARNING, "balance 5.1% lower", "W3"),
            Case(0.901, WARNING, "balance 9.9% lower", "W3"),
            Case(0.899, CRITICAL, "balance 10.1% lower", "W3"),
        ]
        for code in GROWTH:
            with self.subTest(metric=code):
                check_table(self, cases, lambda kept, code=code: step_down(code, kept)[1])

    def test_peak_older_than_60_business_days_no_longer_counts(self):
        values = np.full(len(DAYS), 1e9)
        values[60:] *= 0.92
        graded = peak_drop_levels(BY_CODE["dpk"], peak_drop(frame(values))).iloc[:, 0]
        self.assertEqual(graded.iloc[80], WARNING)
        self.assertEqual(graded.iloc[140], 0)

    def test_one_day_spike_hardly_moves_the_peak(self):
        """W3 is ambiguous; the engine takes the peak of the MA20, so a one-day spike is smoothed away."""
        values = np.full(len(DAYS), 1e9)
        values[100] = 1.2e9
        drop = peak_drop(frame(values)).iloc[:, 0]
        self.assertLess(drop.iloc[130], 0.05)

    @unittest.skip(
        "MISMATCH W3 (float): 1 - 0.95 is 0.050000000000000044, so an exact 5% step reads as "
        "more than 5%; current behaviour pinned in OutOfSpecExactLimitTest"
    )
    def test_exact_5_percent_step_is_not_a_warning(self):
        self.assertEqual(step_down("dpk", 0.95)[1], 0)


class GarchRegimeSpecTest(unittest.TestCase):
    """C: Info when conditional variance is strictly above the 95th percentile of its own past (W6)."""

    @staticmethod
    def grade_today(today: float, past: int = 100) -> int:
        variance = pd.Series(np.r_[np.ones(past), [today]])
        return int(regime_levels(variance).iloc[-1])

    def test_variance_against_its_past_95th_percentile(self):
        cases = [
            Case(0.999, 0, "below the 95th percentile", "W6"),
            Case(1.0, 0, "on the 95th percentile is not above it", "W6"),
            Case(1.0 + 1e-9, INFO, "just above the 95th percentile", "W6"),
            Case(50.0, INFO, "far above is still only Info, never Warning", "W6"),
        ]
        check_table(self, cases, self.grade_today)

    def test_percentile_needs_60_past_values(self):
        cases = [
            Case(59, 0, "59 past values: no percentile yet", "I"),
            Case(60, INFO, "60 past values: percentile available", "I"),
        ]
        check_table(self, cases, lambda past: self.grade_today(50.0, past=past))

    def test_series_garch_cannot_fit_gives_no_alert_and_no_error(self):
        flat = frame(np.full(len(DAYS), 1e9))  # zero returns and fewer than 250 of them
        episodes, fitted, failed = regime_episodes(BY_CODE["dpk"], flat)
        self.assertEqual((episodes, fitted, failed), ([], 0, 1))


class ForecastSpecTest(unittest.TestCase):
    """D: Warning when the next-day breach probability is at least 50% (W7)."""

    def test_probability_threshold_is_inclusive(self):
        cases = [
            Case(0.49, [], "49% stays quiet", "W7"),
            Case(0.50, [WARNING], "50% warns", "W7"),
            Case(0.51, [WARNING], "51% warns", "W7"),
        ]
        for code in ("npl", "cof", "dpk", "kredit"):
            with self.subTest(metric=code):
                check_table(
                    self,
                    cases,
                    lambda p, code=code: [e.level for e in forecast_episodes(BY_CODE[code], one_day_forecast(p))],
                )

    def test_no_forecast_once_the_limit_is_already_crossed(self):
        self.assertEqual(forecast_episodes(BY_CODE["npl"], one_day_forecast(0.99, breached=True)), [])

    def test_lognormal_probability_follows_the_adverse_direction(self):
        def chance(code: str, level: float, trend: float = 0.0) -> float:
            def one(value: float) -> pd.DataFrame:
                return pd.DataFrame({1001: [value]}, index=DAYS[:1])

            probability = breach_probability(BY_CODE[code], one(level), one(0.035), one(trend), one(1e-4))
            return float(probability.iloc[0, 0])

        cases = [
            Case(("npl", 0.035, 0.0), 0.5, "on the ceiling with no trend is a coin flip", "D"),
            Case(("dpk", 0.035, 0.0), 0.5, "on the floor with no trend is a coin flip", "D"),
        ]
        check_table(self, cases, lambda c: round(chance(*c), 12))
        self.assertLess(chance("npl", 0.034), 0.5)
        self.assertGreater(chance("dpk", 0.034), 0.5)
        self.assertGreater(chance("npl", 0.034, trend=0.01), chance("npl", 0.034))
        self.assertGreater(chance("dpk", 0.036, trend=-0.01), chance("dpk", 0.036))


class MedanScenarioSpecTest(unittest.TestCase):
    """F: the BAB 3 example on minimal synthetic series; expected alerts only, never the full list (Q0)."""

    EXPECTED = [
        Case(("coc", "drift"), (WARNING, "2026-10-19", 0.059), "CoC 5.9% above 3.5%, confirmed 19 Oct", "B(i)"),
        Case(("dpk", "drift"), (WARNING, "2026-10-12", 0.067), "DPK 6.7% below its 60-day peak since 12 Oct", "B(ii)"),
        Case(("kol2", "drift"), (WARNING, "2026-09-14", 0.084), "KOL2 8.4% above 6.5% since 14 Sep", "B(i)"),
    ]

    @classmethod
    def setUpClass(cls):
        episodes, _ = detect(medan_series(), with_garch=False)
        cls.active = [e for e in episodes if e.end == AS_OF]

    def observe(self, key: tuple[str, str]) -> tuple[int, str, float]:
        metric, rule = key
        matches = [e for e in self.active if e.metric == metric and e.rule == rule]
        self.assertEqual(len(matches), 1, key)
        episode = matches[0]
        measure = episode.peak_drop if episode.peak_drop is not None else episode.value
        return episode.level, str(episode.start.date()), round(measure, 3)

    def test_the_three_expected_warnings_are_active(self):
        check_table(self, self.EXPECTED, self.observe)

    def test_npl_and_ckpn_have_no_active_alert(self):
        for code in ("npl", "ckpn"):
            with self.subTest(metric=code, ref="F"):
                self.assertEqual([e for e in self.active if e.metric == code], [])

    def test_no_active_critical_from_bab3_rules(self):
        critical = [(e.metric, e.rule) for e in self.active if e.rule in BAB3_RULES and e.level == CRITICAL]
        self.assertEqual(critical, [])


class MedanDataRegressionTest(unittest.TestCase):
    """F on the committed ml/data for UNIT Medan 1 1 2; band and drift only, since GARCH varies by OS."""

    @classmethod
    def setUpClass(cls):
        data = ML_ROOT / "data"
        if not (data / "dpk" / "dpk_dpk_iws_harian.csv").exists():
            raise unittest.SkipTest("ml/data is not available")
        series = build_series(data, pd.Index([MEDAN_CODE]))
        cls.as_of = series["dpk"].index[-1]
        episodes, _ = detect(series, with_garch=False)
        cls.active = [e for e in episodes if e.end == cls.as_of]
        cls.npl_today = float(series["npl"].iloc[-1, 0])

    def observe(self, key: tuple[str, str]) -> tuple[int, str, str]:
        metric, rule = key
        matches = [e for e in self.active if e.metric == metric and e.rule == rule]
        self.assertEqual(len(matches), 1, key)
        episode = matches[0]
        measure = episode.peak_drop if episode.peak_drop is not None else episode.value
        return episode.level, str(episode.start.date()), f"{measure * 100:.1f}"

    def test_data_date_is_the_last_business_day_of_october(self):
        self.assertEqual(self.as_of, AS_OF)

    def test_the_three_documented_warnings_are_active(self):
        cases = [
            Case(("coc", "drift"), (WARNING, "2026-10-19", "5.9"), "CoC 5,9% above 3.5%", "F"),
            Case(("dpk", "drift"), (WARNING, "2026-10-12", "6.7"), "DPK down 6,7% from its peak", "F"),
            Case(("kol2", "drift"), (WARNING, "2026-09-14", "8.4"), "Kol-2 8,4% above 6.5%", "F"),
        ]
        check_table(self, cases, self.observe)

    def test_npl_and_ckpn_have_no_active_alert(self):
        self.assertEqual(f"{self.npl_today * 100:.1f}", "2.8")
        for code in ("npl", "ckpn"):
            with self.subTest(metric=code, ref="F"):
                self.assertEqual([e for e in self.active if e.metric == code], [])


class RuleCombinationSpecTest(unittest.TestCase):
    """G: every rule is evaluated on its own (W1), so several can be active on one metric."""

    def test_band_and_drift_are_both_reported_for_one_metric(self):
        rng = np.random.default_rng(7)
        series = {code: frame(np.full(len(DAYS), 0.01)) for code in BY_CODE}
        npl = 0.02 * np.exp(rng.normal(0, 0.001, len(DAYS)))
        npl[-40:] = 0.04 * np.exp(rng.normal(0, 0.001, 40))  # warning streak above 3.5%
        npl[-1] = 0.06  # sudden jump on the last day
        series["npl"] = frame(npl)
        episodes, _ = detect(series, with_garch=False)
        active = {(e.rule, e.level) for e in episodes if e.metric == "npl" and e.end == DAYS[-1]}
        self.assertIn(("band", CRITICAL), active)
        self.assertIn(("drift", WARNING), active)

    @unittest.skip(
        "TODO W1: the engine emits one episode per rule and has no per-metric level; the worst "
        "level per metric is taken in frontend worstLevel, which is out of scope here"
    )
    def test_metric_level_is_the_worst_active_rule(self):
        self.fail("no per-metric level in ml/scripts/ews")


class MonotonicSpecTest(unittest.TestCase):
    """H: a worse value or a longer breach never lowers the level."""

    def assert_non_decreasing(self, levels: list[int]) -> None:
        for step, (earlier, later) in enumerate(zip(levels, levels[1:])):
            self.assertLessEqual(earlier, later, f"level fell at step {step + 1}")

    def test_higher_ratio_never_lowers_the_ceiling_level(self):
        for code in SPEC_CEILINGS:
            with self.subTest(metric=code):
                self.assert_non_decreasing(
                    [ceiling_worst(code, sustained(value, 60)) for value in np.linspace(0, 0.7, 141)]
                )

    def test_longer_breach_never_lowers_the_ceiling_level(self):
        for code in SPEC_CEILINGS:
            with self.subTest(metric=code):
                self.assert_non_decreasing([ceiling_worst(code, sustained(0.9, days)) for days in range(1, 21)])

    def test_deeper_drop_never_lowers_the_level(self):
        for code in GROWTH:
            with self.subTest(metric=code):
                self.assert_non_decreasing([step_down(code, kept)[1] for kept in np.linspace(1.0, 0.7, 61)])

    def test_larger_adverse_move_never_lowers_the_band_level(self):
        for code in GROWTH + RISK + COSTS:
            with self.subTest(metric=code):
                self.assert_non_decreasing([band_grade(code, z) for z in np.arange(0, 6.25, 0.25)])

    def test_higher_probability_never_removes_a_forecast(self):
        counts = [
            len(forecast_episodes(BY_CODE["npl"], one_day_forecast(p))) for p in np.linspace(0, 1, 21)
        ]
        self.assert_non_decreasing(counts)


class EdgeCaseSpecTest(unittest.TestCase):
    """I: short histories, missing values, non-positive values and zero divisors."""

    def test_short_history_gives_no_alert_and_no_error(self):
        cases = [
            Case(("ceiling", 9), 0, "9 rows cannot hold a 10-day streak", "I"),
            Case(("peak", 78), 0, "78 rows: no MA20 over a full 60-day window yet", "I"),
            Case(("band", 31), 0, "31 rows: no σ from 30 earlier returns yet", "I"),
        ]

        def worst(kind_rows: tuple[str, int]) -> int:
            kind, rows = kind_rows
            if kind == "ceiling":
                return ceiling_worst("npl", frame(np.full(rows, 0.9)))
            if kind == "peak":
                values = np.full(rows, 1e9)
                values[40:] *= 0.5
                return int(peak_drop_levels(BY_CODE["dpk"], peak_drop(frame(values))).max().max())
            return self.band_on_last_row(rows)

        check_table(self, cases, worst)

    def test_band_starts_once_30_earlier_returns_exist(self):
        self.assertEqual(self.band_on_last_row(32), CRITICAL)

    @staticmethod
    def band_on_last_row(rows: int) -> int:
        moves = np.random.default_rng(1).normal(0, 0.002, rows)
        levels = 1e9 * np.exp(np.cumsum(moves))
        levels[-1] *= 0.5
        graded, *_ = band_levels(BY_CODE["dpk"], frame(levels))
        return int(graded.iloc[-1, 0])

    def test_non_positive_values_and_zero_divisors_become_missing(self):
        series = build_fixture(np.full(len(FIXTURE_DAYS), 0.02))
        cases = [
            Case(("kredit", 2), True, "Total OS of 0 is not a value", "I"),
            Case(("npl", 2), True, "NPL share of zero loans is undefined", "I"),
            Case(("kol2", 2), True, "KOL2 share of zero loans is undefined", "I"),
            Case(("coc", 2), True, "CoC divides by zero loans", "I"),
            Case(("ckpn", 2), True, "CKPN is not monitored without loans", "I"),
            Case(("dpk", 3), True, "DPK IWS of 0 is not a value", "I"),
            Case(("dpk_nws", 3), True, "negative DPK NWS is not a value", "I"),
            Case(("cof", 3), True, "CoF divides by zero DPK", "I"),
            Case(("cir", 4), True, "CIR with net interest income at or below zero", "I"),
            Case(("cir", 1), False, "control: a normal office has a CIR", "I"),
        ]
        check_table(self, cases, lambda c: bool(series[c[0]][c[1]].isna().all()))
        for code, table in series.items():
            with self.subTest(metric=code, reason="no infinities reach the rules", ref="I"):
                self.assertFalse(np.isinf(table.to_numpy()).any())

    @unittest.skip(
        "TODO Q3 (missing day): undefined in BAB 3. Today a NaN business day restarts the "
        "10-day count, because the rolling minimum needs 10 values"
    )
    def test_missing_business_day_in_a_ceiling_streak(self):
        self.fail("decide whether a missing business day breaks or pauses the streak")

    @unittest.skip(
        "TODO Q3 (missing day): undefined in BAB 3. Today one NaN blinds the band rule for "
        "about 30 business days, because the 30-day σ needs 30 returns"
    )
    def test_band_after_a_missing_day(self):
        self.fail("decide how the band treats a missing day")

    @unittest.skip(
        "TODO I: band_levels on raw zero or negative levels is undefined (log of 0); the engine "
        "relies on build_series turning them into NaN, which is tested above"
    )
    def test_band_on_raw_non_positive_levels(self):
        self.fail("define band behaviour for non-positive levels")


class OpenQuestionTest(unittest.TestCase):
    """Open questions with no test by decision, listed so they show up in the test output."""

    @unittest.skip(
        "OPEN Q7: dashboard limits KOL2 5% / NPL 3% (backend RISK_METRICS.max) differ from the "
        "EWS ceilings 6.5% / 3.5%; only the EWS ceilings are tested"
    )
    def test_dashboard_limits_match_the_ews_ceilings(self):
        self.fail("not tested by decision")

    @unittest.skip(
        "OPEN Q0/Q1: is DPK NWS one of the '8 metrik utama', and is the 12-month history rule "
        "part of BAB 3? Current behaviour pinned in OutOfSpecExtraRulesTest"
    )
    def test_bab3_metric_catalogue_and_rules(self):
        self.fail("not tested until Q0/Q1 are answered")


class OutOfSpecNplCriticalTest(unittest.TestCase):
    """OUT-OF-SPEC (W4, Q3): current engine behaviour, pinned so a change is noticed. Not the spec."""

    def test_npl_above_5_percent_needs_ten_business_days_before_critical(self):
        graded = ceiling_levels(BY_CODE["npl"], sustained(0.0501, 15, base=0.02)).iloc[:, 0]
        self.assertEqual(graded.iloc[50:59].max(), 0)
        self.assertEqual(graded.iloc[59], CRITICAL)

    def test_npl_spike_above_5_percent_during_a_warning_stays_warning(self):
        values = np.full(len(DAYS), 0.04)
        values[100] = 0.0501
        self.assertEqual(int(ceiling_levels(BY_CODE["npl"], frame(values)).iloc[100, 0]), WARNING)


class OutOfSpecDriftSeverityTest(unittest.TestCase):
    """OUT-OF-SPEC (Q10): a drift episode keeps its worst level and limit after the ratio recovers."""

    def test_episode_stays_critical_after_npl_falls_back_to_the_warning_range(self):
        values = np.full(len(DAYS), 0.02)
        values[50:70] = 0.0501
        values[70:] = 0.04
        (latest,) = [e for e in drift_episodes(BY_CODE["npl"], frame(values)) if e.end == DAYS[-1]]
        self.assertEqual((latest.level, latest.limit), (CRITICAL, 0.05))
        self.assertAlmostEqual(latest.value, 0.04)


class OutOfSpecExactLimitTest(unittest.TestCase):
    """OUT-OF-SPEC (W3): floating point puts an exact 5% step just above the limit."""

    def test_exact_5_percent_step_is_graded_as_a_warning(self):
        drop, level = step_down("dpk", 0.95)
        self.assertGreater(drop, 0.05)
        self.assertEqual(level, WARNING)


class OutOfSpecExtraRulesTest(unittest.TestCase):
    """OUT-OF-SPEC (Q0, Q1): what the engine runs beyond BAB 3 on the Medan example."""

    def test_engine_monitors_dpk_nws_and_adds_history_alerts(self):
        self.assertIn("dpk_nws", BY_CODE)
        self.assertEqual(len(METRICS), 9)
        episodes, _ = detect(medan_series(), with_garch=False)
        extra = {e.metric for e in episodes if e.end == AS_OF and e.rule == "history"}
        self.assertTrue({"dpk", "kol2"} <= extra, extra)


if __name__ == "__main__":
    unittest.main()
