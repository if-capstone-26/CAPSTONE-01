"""Product catalogue: leaf deposit products, loan segments and what each office type offers."""

from __future__ import annotations

import numpy as np

from . import config as cfg

# Leaf deposit products; every published DPK aggregate (IWS / NWS / CASA ...) is a sum of these.
DPK_PRODUCTS = ["tabungan", "giro_retail", "giro_corp", "depo_retail", "depo_corp"]
CORPORATE_PRODUCTS = ["giro_corp", "depo_corp"]
CASA_PRODUCTS = ["tabungan", "giro_retail", "giro_corp"]
DEPOSITO_PRODUCTS = ["depo_retail", "depo_corp"]

LOAN_SEGMENTS = ["mikro", "small", "konsumer", "medium"]

# Median total DPK per office (Rupiah) and dispersion of the lognormal size distribution.
DPK_SIZE_MEDIAN = {cfg.CABANG: 9.0e11, cfg.KCP: 2.5e11, cfg.UNIT: 9.0e10, cfg.KANTOR_KAS: 2.5e10, cfg.REGIONAL_OFFICE: 0.0}
SIZE_LOG_SIGMA = 0.35

# Typical product mix of DPK per office type (shares, renormalised after scenario tilts).
DPK_MIX = {
    cfg.CABANG: {"tabungan": 0.38, "giro_retail": 0.12, "giro_corp": 0.10, "depo_retail": 0.26, "depo_corp": 0.14},
    cfg.KCP: {"tabungan": 0.42, "giro_retail": 0.11, "giro_corp": 0.07, "depo_retail": 0.29, "depo_corp": 0.11},
    cfg.UNIT: {"tabungan": 0.56, "giro_retail": 0.07, "giro_corp": 0.02, "depo_retail": 0.33, "depo_corp": 0.02},
    cfg.KANTOR_KAS: {"tabungan": 0.62, "giro_retail": 0.05, "giro_corp": 0.0, "depo_retail": 0.33, "depo_corp": 0.0},
    cfg.REGIONAL_OFFICE: {p: 0.0 for p in DPK_PRODUCTS},
}

# Median outstanding loans per office type and segment (Rupiah). Missing segment = not offered.
# Unit: Mikro & Konsumer; KCP/KC: Mikro, Small, Konsumer; KK: none; Medium only at the Regional Office.
LOAN_SIZE_MEDIAN = {
    cfg.CABANG: {"mikro": 1.6e11, "small": 3.2e11, "konsumer": 1.8e11},
    cfg.KCP: {"mikro": 3.0e10, "small": 1.0e11, "konsumer": 6.0e10},
    cfg.UNIT: {"mikro": 7.0e10, "konsumer": 1.5e10},
    cfg.KANTOR_KAS: {},
    cfg.REGIONAL_OFFICE: {"medium": 3.5e12},
}


def dpk_mix_matrix(tipe: np.ndarray) -> np.ndarray:
    """(offices, products) base mix shares."""
    return np.array([[DPK_MIX[t][p] for p in DPK_PRODUCTS] for t in tipe])


def loan_size_matrix(tipe: np.ndarray) -> np.ndarray:
    """(offices, segments) median outstanding; 0 where the office type doesn't offer the segment."""
    return np.array([[LOAN_SIZE_MEDIAN[t].get(s, 0.0) for s in LOAN_SEGMENTS] for t in tipe])


def product_index(names: list[str], catalogue: list[str] = DPK_PRODUCTS) -> list[int]:
    return [catalogue.index(n) for n in names]
