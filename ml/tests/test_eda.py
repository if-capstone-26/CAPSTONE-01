"""Unit tests for the EDA helpers. Run from the repo root: python -m unittest discover -s ml/tests"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

try:
    import scipy  # noqa: F401
    import statsmodels  # noqa: F401
except ImportError:
    raise unittest.SkipTest("EDA tests need ml/requirements-eda.txt")

from eda import analysis as an  # noqa: E402
from eda import stats as st  # noqa: E402
from eda.data import load_data, long_to_frame  # noqa: E402


class HelperTest(unittest.TestCase):
    def test_long_to_frame_puts_dates_on_rows(self):
        table = pd.DataFrame(
            {
                "Kode uker": ["2", "2", "1", "1"],
                "NAMA": ["b", "b", "a", "a"],
                "TANGGAL": ["2025-01-01", "2025-01-02"] * 2,
                "NILAI": [2, 4, 1, 3],
            }
        )
        frame = long_to_frame(table)
        self.assertEqual(list(frame.columns), ["2", "1"])
        self.assertEqual(frame.loc["2025-01-02", "2"], 4.0)
        self.assertEqual(frame.loc["2025-01-01", "1"], 1.0)

    def test_log_returns_skip_closed_days(self):
        index = pd.date_range("2025-01-01", periods=4)
        balance = pd.DataFrame({"a": [100.0, 110.0, 110.0, 121.0]}, index=index)
        business = pd.Series([True, True, False, True], index=index)
        returns = st.log_returns(balance, business)
        self.assertEqual(len(returns), 3)
        self.assertAlmostEqual(returns["a"].iloc[-1], np.log(1.1))

    def test_robust_z_ignores_the_outlier_itself(self):
        frame = pd.DataFrame({"a": [1.0, 2.0, 3.0, 2.0, 100.0]})
        z = st.robust_z(frame)["a"]
        self.assertGreater(z.iloc[-1], 50)
        self.assertLess(z.iloc[:-1].abs().max(), 1.5)

    def test_half_rise_day_finds_midpoint(self):
        index = pd.date_range("2025-01-01", periods=200)
        ratio = pd.Series(np.r_[np.full(100, 0.02), np.full(100, 0.06)], index=index)
        self.assertEqual(an.half_rise_day(ratio, smooth=1), index[100])


class DatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load_data()

    def test_integrity_checks_all_pass(self):
        checks = an.integrity_checks(self.data)
        self.assertTrue((checks["pelanggaran"] == 0).all(), checks[checks["pelanggaran"] > 0])

    def test_balances_are_nan_before_opening(self):
        profile = self.data.profile
        late = profile.index[profile["TANGGAL_BUKA"] > self.data.dates[0]][0]
        dpk = self.data.dpk()[late]
        self.assertTrue(dpk[: profile.loc[late, "TANGGAL_BUKA"] - pd.Timedelta(days=1)].isna().all())
        self.assertTrue(dpk[profile.loc[late, "TANGGAL_BUKA"]:].notna().all())

    def test_office_metrics_cover_every_uko(self):
        metrics = an.office_metrics(self.data)
        self.assertEqual(len(metrics), len(self.data.offices(exclude_ro=True)))
        self.assertTrue(metrics["Pertumbuhan DPK"].notna().sum() >= len(metrics) - 4)  # new offices excluded


if __name__ == "__main__":
    unittest.main()
