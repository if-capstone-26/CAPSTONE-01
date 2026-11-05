"""Interest-rate scenario: BI-Rate path and the deposit / loan rates that follow it with a lag.

All rates are in percent per annum.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from .bank_calendar import BankCalendar

# (effective date, BI-Rate %). Decisions of RDG Bank Indonesia, effective the day after the meeting.
# Sep-Oct 2026 has no published decision in our sources and is assumed to hold at 5.75%.
BI_RATE_DECISIONS = [
    ("2025-01-01", 6.00),
    ("2025-01-16", 5.75),
    ("2025-05-22", 5.50),
    ("2025-07-17", 5.25),
    ("2025-08-21", 5.00),
    ("2025-09-18", 4.75),
    ("2026-05-21", 5.25),
    ("2026-06-10", 5.50),
    ("2026-06-18", 5.75),
]

# Funds transfer price: internal rate paid on surplus funding / charged on loans, relative to BI-Rate.
FTP_SPREAD = -0.25

# product -> (intercept, slope on BI-Rate, pass-through half-life in days). target = intercept + slope * BI.
# Calibrated so a typical mix gives a cost of fund near BRI's FY2025 2.87% (see benchmarks.py);
# corporate deposito earns special rates around the BI-Rate.
DEPOSIT_RATE_RULES = {
    "tabungan": (0.30, 0.12, 60),
    "giro_retail": (0.50, 0.20, 30),
    "giro_corp": (0.00, 0.50, 20),
    "depo_retail": (-0.10, 0.85, 45),
    "depo_corp": (0.25, 1.00, 15),
}

# segment -> (yield at BI-Rate 5.5%, slope on BI-Rate, half-life in days). Micro lending carries the highest yield.
LOAN_YIELD_RULES = {
    "mikro": (16.0, 0.30, 120),
    "small": (11.0, 0.60, 90),
    "konsumer": (11.5, 0.40, 120),
    "medium": (11.5, 0.80, 60),
}
LOAN_YIELD_PIVOT = 5.5


@dataclass(frozen=True)
class RateScenario:
    bi_rate: np.ndarray  # (T,)
    ftp: np.ndarray  # (T,)
    deposit: dict[str, np.ndarray]  # product -> (T,)
    loan: dict[str, np.ndarray]  # segment -> (T,)


def bi_rate_path(labels: list[str]) -> np.ndarray:
    decisions = pd.Series(dict(BI_RATE_DECISIONS))
    decisions.index = pd.to_datetime(decisions.index)
    return decisions.reindex(pd.to_datetime(labels), method="ffill").to_numpy()


def smooth_toward(target: np.ndarray, half_life_days: float) -> np.ndarray:
    """Lagged pass-through along the last axis: each day closes a fixed share of the gap to the target."""
    step = 1.0 - np.exp(-np.log(2) / half_life_days)
    out = np.empty_like(target)
    out[..., 0] = target[..., 0]
    for t in range(1, target.shape[-1]):
        out[..., t] = out[..., t - 1] + step * (target[..., t] - out[..., t - 1])
    return out


def build_rates(calendar: BankCalendar) -> RateScenario:
    bi = bi_rate_path(calendar.labels)
    deposit = {
        product: smooth_toward(intercept + slope * bi, half_life)
        for product, (intercept, slope, half_life) in DEPOSIT_RATE_RULES.items()
    }
    loan = {
        segment: smooth_toward(base + slope * (bi - LOAN_YIELD_PIVOT), half_life)
        for segment, (base, slope, half_life) in LOAN_YIELD_RULES.items()
    }
    return RateScenario(bi_rate=bi, ftp=bi + FTP_SPREAD, deposit=deposit, loan=loan)
