"""Reusable helpers for the exploratory data analysis (EDA) of the datasets in ml/data.

- `data`: loads the wide CSVs as date x office frames, with balances masked before an office opens.
- `stats`: descriptive statistics, returns, autocorrelation, stationarity, hierarchy correlation, outliers.
- `analysis`: domain analyses (integrity checks, compositions, calendar effects, Kol-2 -> NPL lag,
  scenario fingerprint) built on `data` and `stats`.
- `plots`: one chart style and palette, axis formatters and the chart builders used by the notebook.

The notebook `ml/notebooks/eda.ipynb` tells the story; this package holds the logic so it can be reused
(e.g. by the modelling notebooks) and tested.
"""

from .data import EdaData, load_data

__all__ = ["EdaData", "load_data"]
