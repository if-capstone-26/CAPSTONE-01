"""Builds the organisation hierarchy: Region -> Area -> KC -> KCP / UNIT / KANTOR KAS."""

from __future__ import annotations

import pandas as pd

from . import config as cfg


def build_dates(start: str = cfg.START_DATE, end: str = cfg.END_DATE) -> list[str]:
    """Daily date labels (YYYY-MM-DD), inclusive of both ends."""
    return pd.date_range(start, end, freq="D").strftime("%Y-%m-%d").tolist()


def risk_profile(code_counter: int) -> str:
    """Deterministic risk profile derived from the running uker code counter."""
    if code_counter % 7 == 0:
        return cfg.BERMASALAH
    if code_counter % 3 == 0:
        return cfg.AGAK_RAWAN
    return cfg.SEHAT


def _office(code, name, tipe, kc_code, kc_name, area, region, risk) -> dict:
    return {
        "Kode uker": code,
        "NAMA_UKER": name,
        "TIPE KANTOR": tipe,
        "Kode Cabang": kc_code,
        "NAMA_CABANG": kc_name,
        "NAMA AREA": area,
        "Region Lengkap": region,
        "Status": "Buka",
        "Risk_Profile": risk,
    }


def build_hierarchy() -> pd.DataFrame:
    """One row per office with META_COLS plus a Risk_Profile column."""
    offices: list[dict] = []
    counter = cfg.FIRST_UKER_CODE

    def next_code() -> str:
        # Risk is computed from the counter *after* it advances (matches the original dataset).
        nonlocal counter
        code = f"{counter:04d}"
        counter += 1
        return code

    for region, areas in cfg.REGIONS:
        for area in areas:
            short_area = area.replace("Area ", "")
            for kc_idx in range(1, cfg.KC_PER_AREA + 1):
                kc_name = f"KC {short_area} {kc_idx}"
                kc_code = next_code()
                offices.append(
                    _office(kc_code, kc_name, cfg.CABANG, kc_code, kc_name, area, region, risk_profile(counter))
                )
                suffix = kc_name.replace("KC ", "")

                for i in range(1, cfg.KCP_PER_KC + 1):
                    code = next_code()
                    offices.append(
                        _office(code, f"KCP {suffix} Sub {i}", cfg.KCP, kc_code, kc_name, area, region,
                                risk_profile(counter))
                    )
                for i in range(1, cfg.UNIT_PER_KC + 1):
                    code = next_code()
                    offices.append(
                        _office(code, f"UNIT {suffix} {i}", cfg.UNIT, kc_code, kc_name, area, region,
                                risk_profile(counter))
                    )
                for i in range(1, cfg.KK_PER_KC + 1):
                    code = next_code()
                    offices.append(
                        _office(code, f"KK {suffix} Kas {i}", cfg.KANTOR_KAS, kc_code, kc_name, area, region,
                                cfg.SEHAT)
                    )

    return pd.DataFrame(offices)
