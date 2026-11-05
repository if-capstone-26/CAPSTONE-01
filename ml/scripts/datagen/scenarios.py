"""Per-office performance scenarios, so every UKO behaves differently and clustering finds distinct groups.

Each office gets one archetype (healthy, expensive funding, deteriorating credit, ...) plus its own random
jitter on every parameter, so no two offices share the same path. Paths change through smooth logistic
transitions at random dates instead of straight lines.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from . import config as cfg
from .bank_calendar import BankCalendar
from .hierarchy import office_groups, opening_days
from .products import (
    CORPORATE_PRODUCTS,
    DEPOSITO_PRODUCTS,
    DPK_PRODUCTS,
    DPK_SIZE_MEDIAN,
    LOAN_SEGMENTS,
    SIZE_LOG_SIGMA,
    dpk_mix_matrix,
    loan_size_matrix,
    product_index,
)

DEFAULT_DPK_DRIFT = {"tabungan": 0.07, "giro_retail": 0.05, "giro_corp": 0.04, "depo_retail": 0.05, "depo_corp": 0.03}
# Base jump intensity (jumps per year): corporate funds move in large blocks, retail rarely.
BASE_JUMP_INTENSITY = {"tabungan": 0.5, "giro_retail": 1.5, "giro_corp": 6.0, "depo_retail": 0.8, "depo_corp": 5.0}

ALL_UKO = (cfg.CABANG, cfg.KCP, cfg.UNIT, cfg.KANTOR_KAS)
LENDING = (cfg.CABANG, cfg.KCP, cfg.UNIT, cfg.REGIONAL_OFFICE)
MIN_SCENARIOS_PER_AREA = 4


@dataclass(frozen=True)
class Scenario:
    name: str
    description: str
    office_types: tuple[str, ...]
    weight: float = 1.0
    dpk_drift: dict[str, float] = field(default_factory=lambda: dict(DEFAULT_DPK_DRIFT))
    deposito_tilt: float = 1.0  # multiplies the deposito share of the DPK mix
    deposit_premium: float = 0.0  # extra deposito rate paid, percentage points
    corp_jump_mult: float = 1.0
    corp_vol_mult: float = 1.0
    loan_drift: float = 0.10
    # Healthy defaults sit around BRI FY2025 (NPL ~3%, SML ~5%); see benchmarks.py.
    kol2: tuple[float, float] = (0.045, 0.045)  # (start, end) share of outstanding
    npl: tuple[float, float] = (0.022, 0.022)
    target_cir: float = 0.45
    opex_growth: float = 0.06  # annual growth of non-interest opex
    events: tuple[str, ...] = ()


def _scaled_drift(factor: float, **overrides: float) -> dict[str, float]:
    drift = {p: v * factor for p, v in DEFAULT_DPK_DRIFT.items()}
    drift.update(overrides)
    return drift


SCENARIOS = {
    s.name: s
    for s in [
        Scenario("sehat", "Kinerja sehat dan stabil", ALL_UKO + (cfg.REGIONAL_OFFICE,), weight=3.0),
        Scenario(
            "tumbuh_agresif", "Ekspansi kredit & DPK cepat, kualitas kredit mulai tertekan", LENDING,
            dpk_drift=_scaled_drift(1.6), loan_drift=0.24, kol2=(0.040, 0.065), npl=(0.020, 0.033), target_cir=0.40,
        ),
        Scenario(
            "dana_mahal", "Pendanaan bergantung deposito berbunga tinggi (COF tinggi)", ALL_UKO,
            dpk_drift=_scaled_drift(1.0, tabungan=0.01, giro_retail=0.0, depo_retail=0.09),
            deposito_tilt=1.9, deposit_premium=0.6, target_cir=0.48,
        ),
        Scenario(
            # Ends above the 5% NPL level that puts a bank under intensive supervision (POJK 15/2017).
            "kredit_memburuk", "Kol-2 & NPL naik tajam, CKPN membengkak", LENDING,
            loan_drift=0.04, kol2=(0.045, 0.100), npl=(0.024, 0.065), target_cir=0.48,
        ),
        Scenario(
            "pemulihan", "Kualitas kredit buruk yang berangsur pulih", LENDING,
            loan_drift=0.07, kol2=(0.095, 0.050), npl=(0.065, 0.030), target_cir=0.52,
        ),
        Scenario(
            "korporat_volatil", "Dana korporasi sangat volatil, ada penarikan besar", (cfg.CABANG, cfg.KCP),
            corp_jump_mult=3.0, corp_vol_mult=1.6, events=("corp_flight",),
        ),
        Scenario(
            "tidak_efisien", "Biaya operasional tinggi (CIR & BOPO tinggi)", ALL_UKO,
            dpk_drift=_scaled_drift(0.6), loan_drift=0.05, target_cir=0.72, opex_growth=0.10,
        ),
        Scenario(
            "dpk_menurun", "Tabungan & giro retail terus tergerus", ALL_UKO, events=("retail_decline",),
        ),
    ]
}

# Segment multipliers on the office-level Kol-2 / NPL ratio.
KOL2_SEGMENT_MULT = {"mikro": 1.2, "small": 1.0, "konsumer": 0.6, "medium": 0.6}
NPL_SEGMENT_MULT = {"mikro": 1.1, "small": 1.2, "konsumer": 0.7, "medium": 0.6}

LATE_OPEN_SIZE_SHARE = 0.15  # opening balance relative to a mature office
LATE_OPEN_RAMP = (1.2, 150.0)  # extra annual drift right after opening, decay (days)


@dataclass(frozen=True)
class OfficeProfiles:
    scenario: np.ndarray  # (N,) scenario name
    open_day: np.ndarray  # (N,)
    dpk_initial: np.ndarray  # (N, P) balance on the opening day
    dpk_drift: np.ndarray  # (N, P, T) annual drift
    dpk_vol_mult: np.ndarray  # (N, P)
    dpk_jump_intensity: np.ndarray  # (N, P) jumps per year
    dpk_event_returns: np.ndarray  # (N, P, T) additive log-returns from scripted events
    deposit_premium: np.ndarray  # (N, P) percentage points
    deposito_credit_day: np.ndarray  # (N,) day of month deposito interest is credited
    loan_initial: np.ndarray  # (N, S)
    loan_drift: np.ndarray  # (N, S, T)
    loan_vol_mult: np.ndarray  # (N, S)
    kol2_target: np.ndarray  # (N, S, T) target ratio paths
    npl_target: np.ndarray  # (N, S, T)
    target_cir: np.ndarray  # (N,)
    opex_growth: np.ndarray  # (N,)


def logistic_path(start: float, end: float, mid: float, width: float, n_days: int) -> np.ndarray:
    """Smooth S-shaped transition from `start` to `end` centred on day `mid`."""
    t = np.arange(n_days)
    return start + (end - start) / (1.0 + np.exp(-(t - mid) / width))


def assign_scenarios(rng: np.random.Generator, offices: pd.DataFrame) -> np.ndarray:
    """Weighted random archetype per office; every area gets at least MIN_SCENARIOS_PER_AREA distinct ones."""
    tipe = offices["TIPE KANTOR"].to_numpy()

    def draw(office_type: str) -> str:
        eligible = [s for s in SCENARIOS.values() if office_type in s.office_types]
        weights = np.array([s.weight for s in eligible])
        return eligible[rng.choice(len(eligible), p=weights / weights.sum())].name

    chosen = np.array([draw(t) for t in tipe], dtype=object)
    for area in offices["NAMA AREA"].unique():
        rows = np.flatnonzero(offices["NAMA AREA"].to_numpy() == area)
        if area == cfg.RO_AREA_LABEL:
            continue
        while len(set(chosen[rows])) < MIN_SCENARIOS_PER_AREA:
            chosen[rows] = [draw(t) for t in tipe[rows]]
    return chosen


def build_profiles(rng: np.random.Generator, offices: pd.DataFrame, calendar: BankCalendar) -> OfficeProfiles:
    n, n_days = len(offices), calendar.n_days
    n_products, n_segments = len(DPK_PRODUCTS), len(LOAN_SEGMENTS)
    tipe = office_groups(offices).tipe
    scenario_names = assign_scenarios(rng, offices)
    scenarios = [SCENARIOS[name] for name in scenario_names]
    open_day = opening_days(offices, calendar.labels)
    t = np.arange(n_days)

    # --- deposits ---------------------------------------------------------------------------------------
    size = np.array([DPK_SIZE_MEDIAN[x] for x in tipe]) * rng.lognormal(0.0, SIZE_LOG_SIGMA, n)
    base_mix = dpk_mix_matrix(tipe)
    depo_idx = product_index(DEPOSITO_PRODUCTS)
    corp_idx = product_index(CORPORATE_PRODUCTS)
    mix = np.zeros((n, n_products))
    for i, s in enumerate(scenarios):
        weights = base_mix[i].copy()
        weights[depo_idx] *= s.deposito_tilt
        offered = weights > 0
        if offered.any():
            mix[i, offered] = rng.dirichlet(weights[offered] / weights[offered].sum() * 60.0)
    dpk_initial = size[:, None] * mix
    late = open_day > 0
    dpk_initial[late] *= LATE_OPEN_SIZE_SHARE

    base_drift = np.array([[s.dpk_drift[p] for p in DPK_PRODUCTS] for s in scenarios])
    base_drift += rng.normal(0.0, 0.02, (n, n_products))
    dpk_drift = np.repeat(base_drift[:, :, None], n_days, axis=2)

    vol_mult = rng.lognormal(0.0, 0.2, (n, n_products))
    jump = np.array([BASE_JUMP_INTENSITY[p] for p in DPK_PRODUCTS])[None, :] * rng.lognormal(0.0, 0.3, (n, n_products))
    for i, s in enumerate(scenarios):
        vol_mult[i, corp_idx] *= s.corp_vol_mult
        jump[i, corp_idx] *= s.corp_jump_mult

    premium = np.zeros((n, n_products))
    premium[:, depo_idx] = np.array([s.deposit_premium for s in scenarios])[:, None]
    premium[:, depo_idx] += rng.normal(0.0, 0.10, (n, len(depo_idx)))

    events = np.zeros((n, n_products, n_days))
    business_days = np.flatnonzero(calendar.business)
    for i, s in enumerate(scenarios):
        if "corp_flight" in s.events:
            day = rng.choice(business_days[(business_days > 60) & (business_days < n_days - 90)])
            flight = business_days[business_days >= day][:5]
            comeback = business_days[business_days >= day + 20][:30]
            depth = rng.uniform(0.45, 0.75)
            events[np.ix_([i], corp_idx, flight)] += -depth / len(flight)
            events[np.ix_([i], corp_idx, comeback)] += depth * rng.uniform(0.3, 0.6) / len(comeback)
        if "retail_decline" in s.events:
            mid = rng.uniform(0.25, 0.55) * n_days
            for product, floor in (("tabungan", -0.25), ("giro_retail", -0.18), ("depo_retail", -0.10)):
                p = DPK_PRODUCTS.index(product)
                dpk_drift[i, p] = logistic_path(dpk_drift[i, p, 0], floor, mid, rng.uniform(20, 60), n_days)

    # --- loans ------------------------------------------------------------------------------------------
    loan_initial = loan_size_matrix(tipe) * rng.lognormal(0.0, SIZE_LOG_SIGMA, (n, n_segments))
    loan_initial[late] *= LATE_OPEN_SIZE_SHARE
    loan_base_drift = np.array([s.loan_drift for s in scenarios])[:, None] + rng.normal(0.0, 0.03, (n, n_segments))
    loan_drift = np.repeat(loan_base_drift[:, :, None], n_days, axis=2)
    loan_vol_mult = rng.lognormal(0.0, 0.2, (n, n_segments))

    kol2_target = np.zeros((n, n_segments, n_days))
    npl_target = np.zeros((n, n_segments, n_days))
    for i, s in enumerate(scenarios):
        mid, width = rng.uniform(0.25, 0.75) * n_days, rng.uniform(30, 120)
        kol2 = logistic_path(*(np.array(s.kol2) * rng.lognormal(0.0, 0.15, 2)), mid, width, n_days)
        npl = logistic_path(*(np.array(s.npl) * rng.lognormal(0.0, 0.15, 2)), mid + 60, width, n_days)  # NPL lags Kol-2
        for j, segment in enumerate(LOAN_SEGMENTS):
            kol2_target[i, j] = kol2 * KOL2_SEGMENT_MULT[segment] * rng.lognormal(0.0, 0.1)
            npl_target[i, j] = npl * NPL_SEGMENT_MULT[segment] * rng.lognormal(0.0, 0.1)

    # Newly opened offices grow fast right after opening.
    ramp_size, ramp_decay = LATE_OPEN_RAMP
    for i in np.flatnonzero(late):
        ramp = np.where(t >= open_day[i], ramp_size * np.exp(-(t - open_day[i]) / ramp_decay), 0.0)
        dpk_drift[i] += ramp
        loan_drift[i] += ramp

    return OfficeProfiles(
        scenario=scenario_names,
        open_day=open_day,
        dpk_initial=dpk_initial,
        dpk_drift=dpk_drift,
        dpk_vol_mult=vol_mult,
        dpk_jump_intensity=jump,
        dpk_event_returns=events,
        deposit_premium=premium,
        deposito_credit_day=rng.integers(1, 29, n),
        loan_initial=loan_initial,
        loan_drift=loan_drift,
        loan_vol_mult=loan_vol_mult,
        kol2_target=kol2_target,
        npl_target=npl_target,
        target_cir=np.array([s.target_cir for s in scenarios]) * rng.lognormal(0.0, 0.08, n),
        opex_growth=np.array([s.opex_growth for s in scenarios]) + rng.normal(0.0, 0.01, n),
    )
