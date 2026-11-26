"""Reproducible synthetic banking dataset generator (DPK, loans, P&L components, ratios, rates)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from . import config as cfg
from .bank_calendar import build_calendar
from .datasets import Simulation, build_tables
from .dpk import simulate_dpk
from .finance import simulate_finance
from .hierarchy import build_hierarchy, office_groups
from .loan import simulate_loans
from .rates import build_rates
from .rkap import draw_rkap
from .scenarios import build_profiles

# One independent random stream per stage: changing one stage never shifts the random numbers of another.
# New stages go last: SeedSequence.spawn gives the earlier streams the same seeds whatever the count.
RNG_STREAMS = ("scenarios", "dpk", "loans", "finance", "rkap")


def simulate(seed: int = cfg.SEED) -> Simulation:
    streams = dict(zip(RNG_STREAMS, (np.random.default_rng(s) for s in np.random.SeedSequence(seed).spawn(len(RNG_STREAMS)))))
    calendar = build_calendar()
    offices = build_hierarchy()
    groups = office_groups(offices)
    rates = build_rates(calendar)
    profiles = build_profiles(streams["scenarios"], offices, calendar)
    dpk = simulate_dpk(streams["dpk"], groups, profiles, calendar, rates)
    loans = simulate_loans(streams["loans"], groups, profiles, calendar, rates)
    finance = simulate_finance(streams["finance"], profiles, calendar, rates, dpk, loans)
    rkap = draw_rkap(streams["rkap"], offices, calendar)
    return Simulation(offices, calendar, rates, profiles, dpk, loans, finance, rkap)


def generate_all(seed: int = cfg.SEED) -> dict[str, pd.DataFrame]:
    """Every dataset keyed by its path relative to the data directory."""
    return build_tables(simulate(seed))


def write_datasets(datasets: dict[str, pd.DataFrame], output_dir: Path) -> list[Path]:
    """Writes each dataset as CSV under output_dir and returns the written paths."""
    written = []
    for relative_path, frame in datasets.items():
        path = output_dir / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        frame.to_csv(path, index=False, lineterminator=cfg.CSV_LINE_TERMINATOR, na_rep=cfg.CSV_NA_REP)
        written.append(path)
    return written


def read_datasets(data_dir: Path) -> dict[str, pd.DataFrame]:
    """Every CSV under data_dir keyed by relative path (forward slashes), metadata columns kept as text.

    Only the literal `NaN` is read as missing, so text such as NAMA AREA "-" stays as is.
    """
    text_cols = {col: str for col in [*cfg.META_COLS, cfg.RKAP_MONTH_COL]}
    return {
        path.relative_to(data_dir).as_posix(): pd.read_csv(
            path, dtype=text_cols, keep_default_na=False, na_values=[cfg.CSV_NA_REP]
        )
        for path in sorted(data_dir.rglob("*.csv"))
    }


__all__ = ["simulate", "generate_all", "write_datasets", "read_datasets"]
