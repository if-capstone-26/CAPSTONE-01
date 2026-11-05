"""Organisation hierarchy: Region -> Area -> KC (konsol) -> KCP / UNIT / KANTOR KAS, plus one Regional Office per region.

KC konsol = KC only + every office whose `Kode Cabang` is that KC. Area = all KC konsol in the area.
Region = all areas + the Regional Office row (Medium loans).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from . import config as cfg


def _office(code, name, tipe, kc_code, kc_name, area, region) -> dict:
    return {
        "Kode uker": code,
        "NAMA_UKER": name,
        "TIPE KANTOR": tipe,
        "Kode Cabang": kc_code,
        "NAMA_CABANG": kc_name,
        "NAMA AREA": area,
        "Region Lengkap": region,
        "Status": "Buka",
    }


def build_hierarchy() -> pd.DataFrame:
    """One row per office (META_COLS)."""
    offices: list[dict] = []
    counter = cfg.FIRST_UKER_CODE

    def next_code() -> str:
        nonlocal counter
        code = f"{counter:04d}"
        counter += 1
        return code

    for region_idx, (region, areas) in enumerate(cfg.REGIONS):
        for area in areas:
            short_area = area.replace("Area ", "")
            for kc_idx in range(1, cfg.KC_PER_AREA + 1):
                kc_name = f"KC {short_area} {kc_idx}"
                kc_code = next_code()
                suffix = kc_name.replace("KC ", "")
                offices.append(_office(kc_code, kc_name, cfg.CABANG, kc_code, kc_name, area, region))
                sub_offices = (
                    [(cfg.KCP, f"KCP {suffix} Sub {i}") for i in range(1, cfg.KCP_PER_KC + 1)]
                    + [(cfg.UNIT, f"UNIT {suffix} {i}") for i in range(1, cfg.UNIT_PER_KC + 1)]
                    + [(cfg.KANTOR_KAS, f"KK {suffix} Kas {i}") for i in range(1, cfg.KK_PER_KC + 1)]
                )
                for tipe, name in sub_offices:
                    offices.append(_office(next_code(), name, tipe, kc_code, kc_name, area, region))

        ro_code = f"{cfg.FIRST_RO_CODE + region_idx:04d}"
        ro_name = f"Regional Office {region}"
        offices.append(_office(ro_code, ro_name, cfg.REGIONAL_OFFICE, ro_code, ro_name, cfg.RO_AREA_LABEL, region))

    return pd.DataFrame(offices)


@dataclass(frozen=True)
class OfficeGroups:
    """Integer group ids per office, used for the hierarchical shock model."""

    region: np.ndarray
    area: np.ndarray
    kc: np.ndarray
    tipe: np.ndarray

    @property
    def n_offices(self) -> int:
        return len(self.tipe)


def office_groups(offices: pd.DataFrame) -> OfficeGroups:
    # Regional Office rows get their own area/KC ids so they share only the national and region factors.
    area_key = np.where(
        offices["TIPE KANTOR"] == cfg.REGIONAL_OFFICE, "RO:" + offices["Kode uker"], offices["NAMA AREA"]
    )
    return OfficeGroups(
        region=pd.factorize(offices["Region Lengkap"])[0],
        area=pd.factorize(area_key)[0],
        kc=pd.factorize(offices["Kode Cabang"])[0],
        tipe=offices["TIPE KANTOR"].to_numpy(),
    )


def opening_days(offices: pd.DataFrame, labels: list[str]) -> np.ndarray:
    """Index of the first day each office is open (0 for offices open from the start)."""
    open_day = np.zeros(len(offices), dtype=int)
    tipe = offices["TIPE KANTOR"].to_numpy()
    for office_type, nth, date in cfg.LATE_OPENINGS:
        row = np.flatnonzero(tipe == office_type)[nth]
        open_day[row] = labels.index(date)
    return open_day
