"""Checks and statistics on the published tables: accounting identities, calendar rules, distribution shape,
volatility clustering, hierarchical correlation, rate linkage and scenario separation.

Every function works on the CSV tables only, so the same checks run on freshly generated data and on the
committed files.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from . import config as cfg
from .bank_calendar import BankCalendar
from .benchmarks import BENCHMARKS, NPL_STRESS_LEVEL, RATIO_PLAUSIBLE_RANGE
from .layout import to_wide_all, with_office_meta

LEAF_TABLES = {
    "tabungan": "dpk/dpk_tabungan_harian.csv",
    "giro_retail": "dpk/dpk_giro_nws_harian.csv",
    "giro_corp": "dpk/dpk_giro_corp_harian.csv",
    "depo_retail": "dpk/dpk_deposito_nws_harian.csv",
    "depo_corp": "dpk/dpk_deposito_corp_harian.csv",
}
DPK_IDENTITIES = [
    ("dpk_iws", ["casa_iws", "deposito_iws"]),
    ("casa_iws", ["tabungan", "giro_iws"]),
    ("giro_iws", ["giro_nws", "giro_corp"]),
    ("deposito_iws", ["deposito_nws", "deposito_corp"]),
    ("dpk_nws", ["casa_nws", "deposito_nws"]),
    ("casa_nws", ["tabungan", "giro_nws"]),
]
LOAN_SEGMENTS = ["mikro", "small", "konsumer", "medium"]
CORRELATION_LEVELS = ["same_office", "same_kc", "same_area", "same_region", "cross_region"]
RATIO_NAMES = ["COF (%)", "COC (%)", "CIR (%)", "BOPO (%)"]
# Volatility clustering must be clearly present, not merely positive.
CLUSTERING_MIN_ACF = 0.05  # median mean-ACF of abs(return), lags 1-10
CLUSTERING_LAGS = 10
LJUNG_BOX_CRITICAL = 18.307  # chi-square(10) at 5%
CLUSTERING_MIN_SIGNIFICANT = 0.80  # share of series whose Ljung-Box test on abs(return) rejects "no clustering"
EARLY_YEAR_DAYS = 10
EARLY_YEAR_TOLERANCE = 0.10  # median of the first days of January vs February, relative difference
LEVEL_LABELS = {
    "same_office": "Antar produk dalam satu UKO",
    "same_kc": "Satu KC (UKO berbeda)",
    "same_area": "Satu area (KC berbeda)",
    "same_region": "Satu region (area berbeda)",
    "cross_region": "Antar region",
}


@dataclass
class Check:
    name: str
    passed: bool
    detail: str


@dataclass
class ValidationResult:
    checks: list[Check] = field(default_factory=list)
    sections: dict[str, pd.DataFrame | str] = field(default_factory=dict)

    @property
    def passed(self) -> bool:
        return all(c.passed for c in self.checks)

    def add(self, name: str, passed: bool, detail: str) -> None:
        self.checks.append(Check(name, bool(passed), detail))


def values(table: pd.DataFrame, dates: list[str]) -> np.ndarray:
    return table[dates].to_numpy(dtype=float)


def log_returns(balance: np.ndarray, business: np.ndarray) -> np.ndarray:
    """Business-day log changes (offices, days-1); NaN where the balance is not positive."""
    with np.errstate(divide="ignore", invalid="ignore"):
        logs = np.where(balance > 0, np.log(np.where(balance > 0, balance, 1.0)), np.nan)
    returns = np.diff(logs, axis=1)
    return returns[:, business[1:]]


def excess_kurtosis(x: np.ndarray) -> float:
    x = x[np.isfinite(x)]
    if len(x) < 30 or x.std() == 0:
        return np.nan
    z = (x - x.mean()) / x.std()
    return float((z**4).mean() - 3.0)


def autocorr(x: np.ndarray, lag: int) -> float:
    x = x[np.isfinite(x)]
    if len(x) <= lag + 10 or x.std() == 0:
        return np.nan
    x = x - x.mean()
    return float((x[:-lag] * x[lag:]).sum() / (x * x).sum())


def ljung_box(x: np.ndarray, lags: int = CLUSTERING_LAGS) -> float:
    """Ljung-Box Q statistic for autocorrelation up to `lags` (chi-square with `lags` dof under no correlation)."""
    x = x[np.isfinite(x)]
    n = len(x)
    if n <= lags + 10 or x.std() == 0:
        return np.nan
    acf = np.array([autocorr(x, lag) for lag in range(1, lags + 1)])
    return float(n * (n + 2) * np.sum(acf**2 / (n - np.arange(1, lags + 1))))


def skewness(x: np.ndarray) -> float:
    x = x[np.isfinite(x)]
    z = (x - x.mean()) / x.std()
    return float((z**3).mean())


# --- checks ----------------------------------------------------------------------------------------------


def check_identities(tables: dict[str, pd.DataFrame], dates: list[str], result: ValidationResult) -> None:
    dpk = {p.split("/")[1][4:-11]: values(t, dates) for p, t in tables.items() if p.startswith("dpk/")}
    worst = max(np.abs(dpk[total] - sum(dpk[part] for part in parts)).max() for total, parts in DPK_IDENTITIES)
    result.add("Identitas DPK (IWS = korporasi + retail, CASA = giro + tabungan, ...)", worst == 0, f"selisih maks {worst:.0f}")

    loans = {p.split("/")[1][5:-11]: values(t, dates) for p, t in tables.items() if p.startswith("loan/")}
    worst = max(np.abs(loans[f"{m}_total"] - sum(loans[f"{m}_{s}"] for s in LOAN_SEGMENTS)).max() for m in ("os", "kol2", "npl"))
    result.add("Total kredit = Mikro + Small + Konsumer + Medium", worst == 0, f"selisih maks {worst:.0f}")
    over = int((loans["kol2_total"] + loans["npl_total"] > loans["os_total"]).sum())
    result.add("Kol-2 + NPL tidak melebihi OS", over == 0, f"{over} sel melanggar")

    tipe = tables["loan/loan_os_total_harian.csv"]["TIPE KANTOR"].to_numpy()
    medium_outside_ro = loans["os_medium"][tipe != cfg.REGIONAL_OFFICE].sum()
    kk_loans = loans["os_total"][tipe == cfg.KANTOR_KAS].sum()
    unit_small = loans["os_small"][tipe == cfg.UNIT].sum()
    result.add(
        "Segmen sesuai tipe kantor (Medium hanya RO, KK tanpa kredit, Unit tanpa Small)",
        medium_outside_ro == 0 and kk_loans == 0 and unit_small == 0,
        f"medium di luar RO={medium_outside_ro:.0f}, kredit KK={kk_loans:.0f}, small di Unit={unit_small:.0f}",
    )


def check_hierarchy(tables: dict[str, pd.DataFrame], result: ValidationResult) -> None:
    meta = tables["dpk/dpk_dpk_iws_harian.csv"][cfg.META_COLS]
    uko = meta[meta["TIPE KANTOR"] != cfg.REGIONAL_OFFICE]
    areas_per_region = uko.groupby("Region Lengkap")["NAMA AREA"].nunique()
    types_per_area = uko.groupby("NAMA AREA")["TIPE KANTOR"].nunique()
    result.add(
        "Hierarki: 2 region x 4 area, setiap area punya KC, KCP, Unit, KK",
        len(areas_per_region) == 2 and (areas_per_region == 4).all() and (types_per_area == 4).all(),
        f"{len(areas_per_region)} region, area/region={areas_per_region.tolist()}, {len(uko)} UKO + "
        f"{(meta['TIPE KANTOR'] == cfg.REGIONAL_OFFICE).sum()} Regional Office",
    )


def check_calendar(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    dates = calendar.labels
    closed_change = ~calendar.business[1:]
    loan = values(tables["loan/loan_os_total_harian.csv"], dates)
    moved = np.abs(np.diff(loan, axis=1))[:, closed_change].max()
    result.add("Kredit tidak bergerak di weekend / libur nasional", moved == 0, f"perubahan maks {moved:.0f}")

    # Retail keeps transacting on closed days (ATM, mobile banking) but less than on business days.
    quiet = closed_change & ~calendar.month_end[1:]
    activity = {}
    for product in ("tabungan", "giro_retail"):
        with np.errstate(divide="ignore", invalid="ignore"):
            changes = np.diff(np.log(values(tables[LEAF_TABLES[product]], dates)), axis=1)
        changes = changes[np.isfinite(changes).all(axis=1)]
        activity[product] = np.median(changes[:, quiet].std(axis=1) / changes[:, calendar.business[1:]].std(axis=1))
    result.add(
        "Hari libur: tabungan & giro retail tetap bergerak (ATM/mobile) tapi lebih tenang dari hari kerja",
        all(0.2 < a < 0.9 for a in activity.values()),
        ", ".join(f"volatilitas libur/hari kerja {p}={a:.2f}" for p, a in activity.items()),
    )

    corp = values(tables[LEAF_TABLES["giro_corp"]], dates)
    moved = np.abs(np.diff(corp, axis=1))[:, quiet].max()
    result.add(
        "Hari libur: giro korporasi diam (RTGS/SKN tutup), hanya berubah saat bunga dikreditkan",
        moved == 0,
        f"perubahan maks di hari libur selain akhir bulan {moved:.0f}",
    )

    tab = values(tables[LEAF_TABLES["tabungan"]], dates)
    before, after = dates.index("2026-03-17"), dates.index("2026-03-24")  # last business day -> end of cuti Lebaran
    alive = tab[:, before] > 0
    falling = (tab[alive, after] < tab[alive, before]).mean()
    result.add(
        "Tabungan terus tertarik selama libur & cuti bersama Lebaran 2026 (18-24 Mar)",
        falling > 0.8,
        f"{falling:.0%} UKO saldo tabungannya turun selama libur",
    )

    jan1 = [i for i, d in enumerate(dates) if d.endswith("-01-01") and i > 0]
    resets = []
    for path, table in tables.items():
        if path.startswith("finance/"):
            v = values(table, dates)
            resets.append(bool((np.abs(v[:, jan1]) < np.abs(v[:, [i - 1 for i in jan1]]) + 1).all()))
    result.add("Komponen laba-rugi akumulatif & reset ke 0 tiap 1 Januari", all(resets), f"{sum(resets)}/{len(resets)} file")

    meta = tables["dpk/dpk_dpk_iws_harian.csv"]
    profile = tables["meta/uko_profile.csv"]
    opened_late = profile["TANGGAL_BUKA"] != dates[0]
    dpk = values(meta, dates)
    zero_before = all(
        (dpk[i, : dates.index(day)] == 0).all() and dpk[i, dates.index(day)] > 0
        for i, day in zip(np.flatnonzero(opened_late), profile.loc[opened_late, "TANGGAL_BUKA"])
    )
    result.add("UKO baru bernilai 0 sebelum tanggal buka", zero_before, f"{int(opened_late.sum())} UKO dibuka di tengah periode")


def distribution_stats(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    dates = calendar.labels
    rows, kurt_all, significant_all = [], [], []
    for product, path in LEAF_TABLES.items():
        balance = values(tables[path], dates)
        returns = log_returns(balance, calendar.business)
        keep = np.isfinite(returns).all(axis=1)
        r = returns[keep]
        kurt = np.nanmedian([excess_kurtosis(x) for x in r])
        arch = np.nanmedian([autocorr(x**2, 1) for x in r])
        arch_abs = np.nanmedian([np.nanmean([autocorr(np.abs(x), lag) for lag in range(1, CLUSTERING_LAGS + 1)]) for x in r])
        significant = np.mean([ljung_box(np.abs(x)) > LJUNG_BOX_CRITICAL for x in r])
        plain = np.nanmedian([autocorr(x, 1) for x in r])
        level = np.log(balance[keep][:, -1])
        rows.append({
            "Produk": product,
            "Excess kurtosis return harian (median)": round(kurt, 2),
            "ACF(1) return^2 (median)": round(arch, 3),
            "ACF abs(return) lag 1-10 (median)": round(arch_abs, 3),
            "Seri signifikan Ljung-Box Q(10) abs(return)": f"{significant:.0%}",
            "ACF(1) return (median)": round(plain, 3),
            "Skew saldo": round(skewness(balance[keep][:, -1]), 2),
            "Skew log-saldo": round(skewness(level), 2),
        })
        kurt_all.append(kurt)
        significant_all.append(significant)
    table = pd.DataFrame(rows)
    result.sections["distribusi"] = table
    result.add("Fat tail: excess kurtosis return harian > 0 untuk semua produk", min(kurt_all) > 0, f"min {min(kurt_all):.2f}")
    acf_min = table["ACF abs(return) lag 1-10 (median)"].min()
    result.add(
        f"Volatility clustering tiap produk (termasuk korporasi): median ACF abs(return) >= {CLUSTERING_MIN_ACF} "
        f"dan >= {CLUSTERING_MIN_SIGNIFICANT:.0%} seri signifikan uji Ljung-Box (5%)",
        acf_min >= CLUSTERING_MIN_ACF and min(significant_all) >= CLUSTERING_MIN_SIGNIFICANT,
        f"ACF min {acf_min:.3f}, seri signifikan min {min(significant_all):.0%}",
    )
    result.add(
        "Lognormal: saldo menceng kanan, log-saldo jauh lebih simetris",
        (table["Skew saldo"] > table["Skew log-saldo"].abs()).all(),
        "lihat tabel distribusi",
    )


def ratio_rows(tables: dict[str, pd.DataFrame], name: str) -> pd.DataFrame:
    ratio = tables["ratio/rasio_keuangan_harian.csv"]
    return ratio[ratio["INDIKATOR_RASIO"] == name].reset_index(drop=True)


def check_ratios(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    """Ratios that don't apply are NaN (never 0) and ratios are plausible from the first days of the year."""
    dates = calendar.labels
    profile = tables["meta/uko_profile.csv"].reset_index(drop=True)
    open_idx = np.array([dates.index(d) for d in profile["TANGGAL_BUKA"]])
    before_open = np.arange(len(dates))[None, :] < open_idx[:, None]
    tipe = profile["TIPE KANTOR"].to_numpy()
    values_of = {name: values(ratio_rows(tables, name), dates) for name in RATIO_NAMES}

    nan_rules = {
        "COC Kantor Kas": np.isnan(values_of["COC (%)"][tipe == cfg.KANTOR_KAS]).all(),
        "COF Regional Office": np.isnan(values_of["COF (%)"][tipe == cfg.REGIONAL_OFFICE]).all(),
        "semua rasio sebelum kantor dibuka": all(np.isnan(v[before_open]).all() for v in values_of.values()),
    }
    zeros = sum(int((v == 0).sum()) for v in values_of.values())
    result.add(
        "Rasio yang tidak berlaku = NaN (COC Kantor Kas, COF Regional Office, sebelum kantor dibuka), tidak ada 0",
        all(nan_rules.values()) and zeros == 0,
        ", ".join(f"{k}: {'NaN' if ok else 'ada angka'}" for k, ok in nan_rules.items()) + f"; nilai 0: {zeros}",
    )

    rows, plausible, stable = [], True, True
    for name, v in values_of.items():
        low, high = RATIO_PLAUSIBLE_RANGE[name]
        lo, hi = np.nanmin(v), np.nanmax(v)
        plausible &= low <= lo and hi <= high
        for year in sorted({d[:4] for d in dates}):
            jan = [i for i, d in enumerate(dates) if d.startswith(f"{year}-01")]
            feb = [i for i, d in enumerate(dates) if d.startswith(f"{year}-02")]
            if not jan or not feb:
                continue
            early, february = np.nanmedian(v[:, jan[:EARLY_YEAR_DAYS]]), np.nanmedian(v[:, feb])
            gap = abs(early / february - 1)
            stable &= gap <= EARLY_YEAR_TOLERANCE
            rows.append({
                "Rasio": name,
                "Tahun": year,
                f"Median 1-{EARLY_YEAR_DAYS} Jan": f"{early:.2%}",
                "Median Feb": f"{february:.2%}",
                "Min-maks Januari": f"{np.nanmin(v[:, jan]):.1%} s.d. {np.nanmax(v[:, jan]):.1%}",
                "Min-maks seluruh data": f"{lo:.1%} s.d. {hi:.1%}",
                "Batas wajar": f"{low:.0%} s.d. {high:.0%}",
            })
    result.sections["awal_tahun"] = pd.DataFrame(rows)
    result.add(
        f"Rasio awal tahun wajar: median {EARLY_YEAR_DAYS} hari pertama Januari dalam "
        f"{EARLY_YEAR_TOLERANCE:.0%} dari median Februari",
        stable,
        "lihat tabel rasio awal tahun",
    )
    result.add(
        "Semua rasio harian dalam batas wajar (termasuk skenario stres)",
        plausible,
        ", ".join(f"{n} {np.nanmin(v):.1%}..{np.nanmax(v):.1%}" for n, v in values_of.items()),
    )


def correlation_ladder(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    dates = calendar.labels
    meta = tables["dpk/dpk_dpk_iws_harian.csv"][cfg.META_COLS]
    series, office_of, product_of = [], [], []
    for p_idx, path in enumerate(LEAF_TABLES.values()):
        returns = log_returns(values(tables[path], dates), calendar.business)
        for office in range(len(meta)):
            if np.isfinite(returns[office]).all() and returns[office].std() > 0:
                series.append(returns[office])
                office_of.append(office)
                product_of.append(p_idx)
    corr = np.corrcoef(np.array(series))
    office_of, product_of = np.array(office_of), np.array(product_of)
    region = meta["Region Lengkap"].to_numpy()[office_of]
    area = meta["NAMA AREA"].to_numpy()[office_of]
    kc = meta["Kode Cabang"].to_numpy()[office_of]

    same = lambda a: a[:, None] == a[None, :]  # noqa: E731
    upper = np.triu(np.ones_like(corr, dtype=bool), k=1)
    same_product = same(product_of)
    masks = {
        "same_office": same(office_of) & ~same_product,
        "same_kc": same(kc) & ~same(office_of) & same_product,
        "same_area": same(area) & ~same(kc) & same_product,
        "same_region": same(region) & ~same(area) & same_product,
        "cross_region": ~same(region) & same_product,
    }
    means = {level: float(corr[mask & upper].mean()) for level, mask in masks.items()}
    result.sections["korelasi"] = pd.DataFrame(
        [{"Tingkat": LEVEL_LABELS[k], "Rata-rata korelasi perubahan harian": round(v, 3), "Jumlah pasangan": int((masks[k] & upper).sum())} for k, v in means.items()]
    )
    ordered = all(means[a] > means[b] for a, b in zip(CORRELATION_LEVELS, CORRELATION_LEVELS[1:]))
    result.add(
        "Korelasi: satu UKO > satu KC > satu area > satu region > antar region",
        ordered,
        " > ".join(f"{means[k]:.3f}" for k in CORRELATION_LEVELS),
    )


def rate_linkage(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    dates = calendar.labels
    rates = tables["rates/suku_bunga_harian.csv"].set_index("INDIKATOR")[dates]
    ratio = tables["ratio/rasio_keuangan_harian.csv"]
    cof = ratio[ratio["INDIKATOR_RASIO"] == "COF (%)"]
    cof = cof[cof["TIPE KANTOR"] != cfg.REGIONAL_OFFICE]
    dpk = values(tables["dpk/dpk_dpk_iws_harian.csv"], dates)
    depo = values(tables["dpk/dpk_deposito_iws_harian.csv"], dates)
    month_ends = [i for i, d in enumerate(dates) if calendar.month_end[i]]
    share = depo.sum(axis=0) / dpk.sum(axis=0)

    monthly = pd.DataFrame({
        "Bulan": [dates[i][:7] for i in month_ends],
        "BI-Rate": [rates.loc["BI-Rate"].iloc[i] for i in month_ends],
        "Bunga deposito retail": [rates.loc["Bunga Deposito Retail"].iloc[i] for i in month_ends],
        "Porsi deposito di DPK": [share[i] for i in month_ends],
        "COF median UKO (YTD)": [cof[dates[i]].median() for i in month_ends],
    })
    result.sections["suku_bunga"] = monthly.round(4)
    # Spot cost of funds (deposit rate x mix) should follow the BI-Rate with a lag.
    deposit_rate = rates.loc["Bunga Deposito Retail"].to_numpy()
    corr = np.corrcoef(rates.loc["BI-Rate"].to_numpy()[:-60], deposit_rate[60:])[0, 1]
    hike = dates.index("2026-05-21")
    shift = share[-1] - share[hike - 1]
    result.add(
        "Suku bunga: bunga deposito mengikuti BI-Rate (lag 60 hari) & porsi deposito naik setelah kenaikan BI-Rate",
        corr > 0.8 and shift > 0,
        f"korelasi={corr:.2f}, porsi deposito {share[hike - 1]:.1%} -> {share[-1]:.1%}",
    )


def scenario_summary(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    dates = calendar.labels
    last = dates[-1]
    profile = tables["meta/uko_profile.csv"].set_index("Kode uker")
    ratio = tables["ratio/rasio_keuangan_harian.csv"]
    wide = ratio.pivot_table(index="Kode uker", columns="INDIKATOR_RASIO", values=last, dropna=False)
    npl = tables["loan/loan_npl_total_harian.csv"].set_index("Kode uker")[last]
    kol2 = tables["loan/loan_kol2_total_harian.csv"].set_index("Kode uker")[last]
    os_ = tables["loan/loan_os_total_harian.csv"].set_index("Kode uker")[last]
    dpk = tables["dpk/dpk_dpk_iws_harian.csv"].set_index("Kode uker")[dates]
    growth = (dpk[last] / dpk[dates[364]] - 1).where(dpk[dates[364]] > 0)
    frame = wide.join(profile["SKENARIO"])
    has_loans = os_ > 0  # COF / COC are already NaN in the CSV where they don't apply
    frame["NPL"] = (npl / os_).where(has_loans)
    frame["KOL2"] = (kol2 / os_).where(has_loans)
    frame["Pertumbuhan DPK 10 bln terakhir"] = growth
    summary = frame.groupby("SKENARIO").median().round(4)
    summary.insert(0, "Jumlah UKO", frame.groupby("SKENARIO").size())
    result.sections["skenario"] = summary

    healthy = summary.loc["sehat"]
    rows = []
    for bench in BENCHMARKS:
        low, high = bench.healthy
        value = healthy[bench.key]
        ok = low <= value <= high
        rows.append({
            "Rasio": bench.name,
            "Median UKO sehat": f"{value:.2%}",
            "Rentang sehat dipakai": f"{low:.1%} - {high:.1%}",
            "Acuan": bench.reference,
            "Sumber": bench.source,
            "Sesuai": "✅" if ok else "❌",
        })
        result.add(f"Acuan resmi - {bench.name} UKO sehat dalam {low:.1%}-{high:.1%}", ok, f"median {value:.2%}")
    result.sections["acuan"] = pd.DataFrame(rows)

    stressed = summary.loc["kredit_memburuk", "NPL"]
    result.add(
        f"UKO kredit memburuk: NPL gross naik melewati {NPL_STRESS_LEVEL:.0%} (ambang stres internal dataset, "
        "> 2x median UKO sehat; bukan ambang regulasi)",
        stressed > NPL_STRESS_LEVEL and stressed > 2 * healthy["NPL"],
        f"median NPL gross akhir {stressed:.2%} vs sehat {healthy['NPL']:.2%}",
    )
    separated = (
        summary.loc["dana_mahal", "COF (%)"] > healthy["COF (%)"]
        and summary.loc["kredit_memburuk", "COC (%)"] > healthy["COC (%)"]
        and summary.loc["tidak_efisien", "CIR (%)"] > healthy["CIR (%)"]
        and summary.loc["dpk_menurun", "Pertumbuhan DPK 10 bln terakhir"] < healthy["Pertumbuhan DPK 10 bln terakhir"]
    )
    result.add("Skenario terpisah jelas (bahan clustering)", separated, "lihat tabel skenario")


VALIDATORS = (
    check_hierarchy, check_identities, check_calendar, check_ratios, distribution_stats, correlation_ladder, rate_linkage,
    scenario_summary,
)


def check_layout(tables: dict[str, pd.DataFrame], calendar: BankCalendar, result: ValidationResult) -> None:
    """Every daily table is long, key-only and complete: one row per series and calendar day, in date order, and
    no office metadata besides Kode uker (that lives in the profile, which covers every office)."""
    problems = []
    profile_codes = set(tables[cfg.PROFILE_TABLE][cfg.OFFICE_KEY])
    for path, table in tables.items():
        if path in cfg.LOOKUP_TABLES:
            continue
        if cfg.DATE_COL not in table.columns or cfg.VALUE_COL not in table.columns:
            problems.append(f"{path}: tanpa kolom {cfg.DATE_COL}/{cfg.VALUE_COL}")
            continue
        extra = [c for c in cfg.META_COLS if c != cfg.OFFICE_KEY and c in table.columns]
        if extra:
            problems.append(f"{path}: kolom metadata {extra} (seharusnya hanya di profil)")
        if cfg.OFFICE_KEY in table.columns and set(table[cfg.OFFICE_KEY]) != profile_codes:
            problems.append(f"{path}: {cfg.OFFICE_KEY} tidak sama dengan profil")
        keys = [c for c in table.columns if c not in (cfg.DATE_COL, cfg.VALUE_COL)]
        per_series = table.groupby(keys, sort=False)[cfg.DATE_COL].agg(list)
        if not all(days == calendar.labels for days in per_series):
            problems.append(f"{path}: tanggal tidak lengkap/urut per seri")
    result.add(
        f"Format long key-only: satu baris per seri x tanggal ({cfg.DATE_COL}, {cfg.VALUE_COL}), metadata di profil",
        not problems,
        "; ".join(problems) or f"{len(tables) - len(cfg.LOOKUP_TABLES)} tabel harian",
    )


def validate(tables: dict[str, pd.DataFrame], calendar: BankCalendar) -> ValidationResult:
    """Runs every check on the published (long, key-only) tables; all but the layout check see them pivoted to one
    column per date with the office metadata joined back from the profile."""
    result = ValidationResult()
    check_layout(tables, calendar, result)
    profile = tables[cfg.PROFILE_TABLE]
    tables = {
        path: table if path in cfg.LOOKUP_TABLES else with_office_meta(table, profile)
        for path, table in to_wide_all(tables).items()
    }
    dates = calendar.labels
    for validator in VALIDATORS:
        if validator is check_identities:
            validator(tables, dates, result)
        elif validator is check_hierarchy:
            validator(tables, result)
        else:
            validator(tables, calendar, result)
    return result
