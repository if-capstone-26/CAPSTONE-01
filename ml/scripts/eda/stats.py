"""Statistics used by the EDA. All functions take frames with dates as rows and series (offices) as columns."""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats as sps

from datagen.validation import LJUNG_BOX_CRITICAL, autocorr, ljung_box

HIERARCHY_LEVELS = {
    "same_kc": "Satu KC",
    "same_area": "Satu area (KC berbeda)",
    "same_region": "Satu region (area berbeda)",
    "cross_region": "Antar region",
}


# ---- descriptive --------------------------------------------------------------------------------------------
def describe(values: pd.DataFrame | pd.Series) -> pd.DataFrame:
    """count/mean/std/percentiles plus skewness and excess kurtosis, per column (NaN skipped)."""
    frame = values.to_frame() if isinstance(values, pd.Series) else values
    table = frame.describe(percentiles=[0.05, 0.25, 0.5, 0.75, 0.95]).T
    table["skew"] = frame.skew()
    table["kurtosis"] = frame.kurt()  # excess kurtosis (normal = 0)
    return table


def latest(frame: pd.DataFrame) -> pd.Series:
    """Last observation of each column."""
    return frame.ffill().iloc[-1]


def growth(frame: pd.DataFrame, start: str | None = None, end: str | None = None) -> pd.Series:
    """Relative change per column between two dates (first valid value if start is before opening)."""
    window = frame.loc[start:end]
    first = window.bfill().iloc[0]
    last = window.ffill().iloc[-1]
    return last / first.where(first > 0) - 1


def missing_matrix(frame: pd.DataFrame, by: pd.Series) -> pd.DataFrame:
    """Share of NaN per group (rows) and month (columns)."""
    monthly = frame.isna().groupby(frame.index.to_period("M")).mean().T
    return monthly.groupby(by.reindex(monthly.index)).mean()


# ---- returns & time-series shape ----------------------------------------------------------------------------
def log_returns(balance: pd.DataFrame, business: pd.Series) -> pd.DataFrame:
    """Daily log change on business days (closed days carry no information for most products)."""
    logs = np.log(balance.where(balance > 0))
    return logs.diff()[business.reindex(balance.index).to_numpy()]


def acf(x: pd.Series | np.ndarray, lags: int = 20) -> np.ndarray:
    values = np.asarray(x, dtype=float)
    return np.array([autocorr(values, lag) for lag in range(1, lags + 1)])


def acf_frame(returns: pd.DataFrame, lags: int = 20) -> pd.DataFrame:
    """Median and quartiles across series of the ACF of returns and of abs(returns)."""
    rows = {}
    for label, transform in (("return", lambda s: s), ("abs(return)", np.abs)):
        values = np.array([acf(transform(returns[c].dropna()), lags) for c in returns.columns])
        rows[label] = np.nanmedian(values, axis=0)
        rows[f"{label} q25"] = np.nanpercentile(values, 25, axis=0)
        rows[f"{label} q75"] = np.nanpercentile(values, 75, axis=0)
    return pd.DataFrame(rows, index=pd.RangeIndex(1, lags + 1, name="lag"))


def clustering_share(returns: pd.DataFrame, lags: int = 10) -> float:
    """Share of series whose Ljung-Box test on abs(return) rejects 'no autocorrelation' at 5%."""
    q = np.array([ljung_box(np.abs(returns[c].dropna().to_numpy()), lags) for c in returns.columns])
    q = q[np.isfinite(q)]
    return float((q > LJUNG_BOX_CRITICAL).mean())


def shape_summary(returns: dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Per product: median skewness, median excess kurtosis, Jarque-Bera rejection rate, clustering share."""
    rows = []
    for name, frame in returns.items():
        clean = frame.dropna(axis=1, how="all")
        jb = [sps.jarque_bera(clean[c].dropna()).pvalue for c in clean.columns if clean[c].count() > 30]
        rows.append(
            {
                "produk": name,
                "seri": clean.shape[1],
                "std harian (median)": clean.std().median(),
                "skew (median)": clean.skew().median(),
                "excess kurtosis (median)": clean.kurt().median(),
                "tolak normal (JB, 5%)": float(np.mean(np.array(jb) < 0.05)),
                "ACF |r| lag 1 (median)": float(np.nanmedian([autocorr(np.abs(clean[c].dropna().to_numpy()), 1) for c in clean.columns])),
                "clustering signifikan (Ljung-Box)": clustering_share(clean),
            }
        )
    return pd.DataFrame(rows).set_index("produk")


def adf_table(series: dict[str, pd.Series]) -> pd.DataFrame:
    """Augmented Dickey-Fuller test (H0: unit root / non-stationary) for each named series."""
    from statsmodels.tsa.stattools import adfuller

    rows = []
    for name, values in series.items():
        clean = values.dropna()
        stat, pvalue, *_ = adfuller(clean, autolag="AIC")
        rows.append({"seri": name, "ADF stat": stat, "p-value": pvalue, "stasioner (5%)": pvalue < 0.05})
    return pd.DataFrame(rows).set_index("seri")


def stl_decompose(series: pd.Series, period: int):
    from statsmodels.tsa.seasonal import STL

    return STL(series.dropna(), period=period, robust=True).fit()


def lead_lag(leader: pd.Series, follower: pd.Series, max_lag: int) -> pd.Series:
    """corr(leader(t), follower(t + lag)) for lag = 0..max_lag, on first differences."""
    a, b = leader.diff(), follower.diff()
    return pd.Series({lag: a.corr(b.shift(-lag)) for lag in range(max_lag + 1)}, name="korelasi")


# ---- hierarchy --------------------------------------------------------------------------------------------
def pair_levels(profile: pd.DataFrame, offices: pd.Index) -> pd.DataFrame:
    """Hierarchy level of every office pair (upper triangle)."""
    meta = profile.loc[offices]
    kc, area, region = (meta[c].to_numpy() for c in ("Kode Cabang", "NAMA AREA", "Region Lengkap"))
    same = lambda a: a[:, None] == a[None, :]  # noqa: E731
    level = np.select(
        [same(kc), same(area), same(region)], ["same_kc", "same_area", "same_region"], default="cross_region"
    )
    i, j = np.triu_indices(len(offices), k=1)
    return pd.DataFrame({"a": offices[i], "b": offices[j], "level": level[i, j]})


def hierarchy_correlation(returns: pd.DataFrame, profile: pd.DataFrame) -> pd.DataFrame:
    """Correlation of daily changes for every office pair, labelled with their hierarchy level."""
    clean = returns.dropna(axis=1, thresh=int(0.9 * len(returns)))
    clean = clean.loc[:, clean.std() > 0]
    corr = clean.corr()
    pairs = pair_levels(profile, clean.columns)
    pairs["korelasi"] = corr.to_numpy()[np.triu_indices(len(clean.columns), k=1)]
    pairs["tingkat"] = pairs["level"].map(HIERARCHY_LEVELS)
    return pairs


# ---- outliers ---------------------------------------------------------------------------------------------
def robust_z(frame: pd.DataFrame) -> pd.DataFrame:
    """(x - median) / (1.4826 * MAD) per column: a z-score that large outliers cannot inflate."""
    median = frame.median()
    mad = (frame - median).abs().median() * 1.4826
    return (frame - median) / mad.where(mad > 0)


def top_moves(returns: pd.DataFrame, profile: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    """The n largest absolute daily moves with office, date and robust z-score."""
    z = robust_z(returns)
    stacked = returns.stack().rename("return").to_frame()
    stacked["robust_z"] = z.stack()
    stacked = stacked.reindex(stacked["return"].abs().sort_values(ascending=False).index[:n])
    stacked = stacked.reset_index()
    stacked.columns = ["tanggal", "Kode uker", "return", "robust_z"]
    meta = profile[["NAMA_UKER", "TIPE KANTOR", "SKENARIO"]]
    return stacked.join(meta, on="Kode uker")


__all__ = [
    "HIERARCHY_LEVELS",
    "acf",
    "acf_frame",
    "adf_table",
    "clustering_share",
    "describe",
    "growth",
    "hierarchy_correlation",
    "latest",
    "lead_lag",
    "log_returns",
    "missing_matrix",
    "pair_levels",
    "robust_z",
    "shape_summary",
    "stl_decompose",
    "top_moves",
]
