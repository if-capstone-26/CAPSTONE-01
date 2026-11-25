"""Next-day (t+1) forecast of every dashboard trend series per UKO.

Pipeline: series.py (the same series the dashboard charts) -> models.py (Chronos-Bolt, EWMA drift, naive) ->
backtest.py (rolling one-day-ahead scoring that picks a model per series) -> report.py.
"""
