"""One chart style for the whole EDA: palette, formatters and the chart builders used by the notebook.

Colors follow a fixed categorical order (never cycled) so a scenario, office type or product keeps the same
color in every chart. The order is colorblind-checked: adjacent slots stay distinguishable.
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib.ticker import FuncFormatter, PercentFormatter

from .data import ML_ROOT

FIGURE_DIR = ML_ROOT / "reports" / "eda" / "figures"

# Categorical slots (fixed order), sequential ramp and diverging map.
CATEGORICAL = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"]
NEUTRAL = "#8a8985"
TEXT_PRIMARY, TEXT_SECONDARY, GRID = "#0b0b0b", "#52514e", "#e4e3df"
SURFACE = "#fcfcfb"
SEQUENTIAL = "Blues"
DIVERGING = sns.blend_palette(["#1c5cab", "#86b6ef", "#f0efec", "#ef9a99", "#b52f2f"], as_cmap=True)

SCENARIO_ORDER = [
    "sehat", "tumbuh_agresif", "pemulihan", "dana_mahal",
    "korporat_volatil", "dpk_menurun", "tidak_efisien", "kredit_memburuk",
]
OFFICE_TYPE_ORDER = ["CABANG", "KCP", "UNIT", "KANTOR KAS", "REGIONAL OFFICE"]

SCENARIO_COLORS = dict(zip(SCENARIO_ORDER, CATEGORICAL))
OFFICE_TYPE_COLORS = dict(zip(OFFICE_TYPE_ORDER, CATEGORICAL))


def palette_for(labels: list[str]) -> dict[str, str]:
    """Fixed-order colors for an arbitrary label list (max 8)."""
    if len(labels) > len(CATEGORICAL):
        raise ValueError("more than 8 categories: fold the rest into 'Lainnya' or use small multiples")
    return dict(zip(labels, CATEGORICAL))


def setup_style() -> None:
    """Quiet axes, light grid, readable fonts; call once at the top of the notebook."""
    sns.set_theme(style="whitegrid", context="notebook")
    plt.rcParams.update(
        {
            "figure.dpi": 100,
            "savefig.dpi": 110,
            "figure.facecolor": SURFACE,
            "axes.facecolor": SURFACE,
            "savefig.facecolor": SURFACE,
            "axes.edgecolor": GRID,
            "axes.labelcolor": TEXT_SECONDARY,
            "axes.titlecolor": TEXT_PRIMARY,
            "axes.titlesize": 12,
            "axes.titleweight": "semibold",
            "axes.titlelocation": "left",
            "axes.spines.top": False,
            "axes.spines.right": False,
            "grid.color": GRID,
            "grid.linewidth": 0.8,
            "xtick.color": TEXT_SECONDARY,
            "ytick.color": TEXT_SECONDARY,
            "legend.frameon": False,
            "lines.linewidth": 2.0,
            "date.converter": "concise",
            "axes.prop_cycle": plt.cycler(color=CATEGORICAL),
        }
    )


# ---- formatters ---------------------------------------------------------------------------------------------
def _rupiah(value: float, _pos=None) -> str:
    sign, value = ("−" if value < 0 else ""), abs(value)
    for size, suffix in ((1e12, " T"), (1e9, " M"), (1e6, " jt")):
        if value >= size:
            return f"{sign}Rp{value / size:,.1f}{suffix}".replace(",", "_").replace(".", ",").replace("_", ".")
    return f"{sign}Rp{value:,.0f}".replace(",", ".")


def rupiah_axis(ax, axis: str = "y") -> None:
    """Rupiah with Indonesian units: jt (juta), M (miliar), T (triliun)."""
    (ax.yaxis if axis == "y" else ax.xaxis).set_major_formatter(FuncFormatter(_rupiah))


def percent_axis(ax, axis: str = "y", decimals: int | None = None) -> None:
    """Decimal fractions shown as percent (0.035 -> 3.5%); decimals=None picks enough digits for the range."""
    (ax.yaxis if axis == "y" else ax.xaxis).set_major_formatter(PercentFormatter(1.0, decimals=decimals))


def format_rupiah(value: float) -> str:
    return _rupiah(value)


# ---- chart builders -----------------------------------------------------------------------------------------
def band(ax, frame: pd.DataFrame, color: str, label: str, quantiles=(0.25, 0.75)) -> None:
    """Median line with an inter-quantile band across the columns of frame."""
    low, high = frame.quantile(quantiles[0], axis=1), frame.quantile(quantiles[1], axis=1)
    ax.fill_between(frame.index, low, high, color=color, alpha=0.15, linewidth=0)
    ax.plot(frame.index, frame.median(axis=1), color=color, label=label)


def direct_label(ax, x, y, text: str, color: str = TEXT_SECONDARY, dx: float = 4) -> None:
    ax.annotate(text, (x, y), xytext=(dx, 0), textcoords="offset points", va="center", fontsize=9, color=color)


def reference_line(ax, value: float, text: str, axis: str = "y", color: str = NEUTRAL) -> None:
    """Dashed benchmark line with its label at the end."""
    if axis == "y":
        ax.axhline(value, color=color, linestyle="--", linewidth=1)
        ax.annotate(text, (1, value), xycoords=("axes fraction", "data"), xytext=(-2, 3),
                    textcoords="offset points", ha="right", va="bottom", fontsize=8, color=TEXT_SECONDARY)
    else:
        ax.axvline(value, color=color, linestyle="--", linewidth=1)
        ax.annotate(text, (value, 1), xycoords=("data", "axes fraction"), xytext=(3, -2),
                    textcoords="offset points", ha="left", va="top", fontsize=8, color=TEXT_SECONDARY)


def healthy_band(ax, low: float, high: float, text: str = "rentang sehat") -> None:
    ax.axhspan(low, high, color="#1baf7a", alpha=0.08, linewidth=0)
    ax.annotate(text, (0.005, high), xycoords=("axes fraction", "data"), xytext=(2, -2),
                textcoords="offset points", va="top", fontsize=8, color=TEXT_SECONDARY)


def stacked_area(ax, frame: pd.DataFrame, colors: dict[str, str]) -> None:
    """Stacked area with a thin surface-colored gap between layers."""
    ax.stackplot(frame.index, frame.T.to_numpy(), labels=frame.columns,
                 colors=[colors[c] for c in frame.columns], edgecolor=SURFACE, linewidth=1.0, alpha=0.9)


def calendar_heatmap(ax, series: pd.Series, cmap=DIVERGING, center: float = 0.0, fmt=None, vmax=None):
    """Day-of-month (x) by month (y) heatmap of a daily series."""
    frame = pd.DataFrame({"bulan": series.index.strftime("%Y-%m"), "tgl": series.index.day, "v": series.to_numpy()})
    grid = frame.pivot(index="bulan", columns="tgl", values="v")
    limit = vmax if vmax is not None else np.nanpercentile(np.abs(grid.to_numpy() - center), 98)
    sns.heatmap(grid, ax=ax, cmap=cmap, center=center, vmin=center - limit, vmax=center + limit,
                linewidths=0.4, linecolor=SURFACE, cbar_kws={"shrink": 0.7, "format": fmt})
    ax.set_xlabel("tanggal dalam bulan")
    ax.set_ylabel("")
    ax.grid(False)
    return grid


def legend_outside(ax, title: str | None = None, ncol: int = 1) -> None:
    ax.legend(title=title, loc="upper left", bbox_to_anchor=(1.01, 1), ncol=ncol, fontsize=9, title_fontsize=9)


def legend_below(ax, title: str | None = None, ncol: int = 4) -> None:
    ax.legend(title=title, loc="upper center", bbox_to_anchor=(0.5, -0.12), ncol=ncol, fontsize=9, title_fontsize=9)


def save(fig, name: str, directory: Path = FIGURE_DIR) -> Path:
    """Saves the figure as PNG under reports/eda/figures (used by the summary report)."""
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{name}.png"
    fig.savefig(path, bbox_inches="tight")
    return path


__all__ = [
    "CATEGORICAL",
    "DIVERGING",
    "FIGURE_DIR",
    "NEUTRAL",
    "OFFICE_TYPE_COLORS",
    "OFFICE_TYPE_ORDER",
    "SCENARIO_COLORS",
    "SCENARIO_ORDER",
    "SEQUENTIAL",
    "band",
    "calendar_heatmap",
    "direct_label",
    "format_rupiah",
    "healthy_band",
    "legend_below",
    "legend_outside",
    "palette_for",
    "percent_axis",
    "reference_line",
    "rupiah_axis",
    "save",
    "setup_style",
    "stacked_area",
]
