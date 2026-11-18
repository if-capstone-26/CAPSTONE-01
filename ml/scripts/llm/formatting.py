"""Indonesian display strings for every number the LLM may quote (the LLM never formats numbers itself)."""

from __future__ import annotations

import math
import re

NUMBER = re.compile(r"(?<![\w-])[+\-−]?\d+(?:[.,]\d+)*")


def decimal(value: float, digits: int = 1) -> str:
    """1234.5 -> "1.234,5" (Indonesian separators)."""
    text = f"{value:,.{digits}f}"
    return text.replace(",", "_").replace(".", ",").replace("_", ".")


def signed(value: float, digits: int, suffix: str) -> str:
    """Signed text of `value` (already scaled); a value that rounds to zero gets no sign."""
    rounded = round(value, digits)
    if rounded == 0:
        return f"{decimal(0.0, digits)}{suffix}"
    text = decimal(abs(rounded), digits) + suffix
    return f"+{text}" if rounded > 0 else f"−{text}"


def percent(value: float, digits: int = 1) -> str:
    """0.042 -> "4,2%"."""
    return f"{decimal(value * 100, digits)}%".replace("-", "−")


def points(change: float, digits: int = 1) -> str:
    """Change of a ratio in percentage points: 0.006 -> "+0,6 pp"."""
    return signed(change * 100, digits, " pp")


def relative(change: float, digits: int = 1) -> str:
    """Relative change: 0.052 -> "+5,2%"."""
    return signed(change * 100, digits, "%")


def rupiah(value: float) -> str:
    """Amount in rupiah with T (triliun), M (miliar) or Jt (juta): 1.23e12 -> "Rp1,23 T"."""
    for size, suffix, digits in ((1e12, "T", 2), (1e9, "M", 1), (1e6, "Jt", 1)):
        if abs(value) >= size:
            return f"Rp{decimal(value / size, digits)} {suffix}".replace("-", "−")
    return f"Rp{decimal(value, 0)}".replace("-", "−")


def value_text(value: float | None, unit: str) -> str | None:
    if value is None or not math.isfinite(value):
        return None
    return percent(value) if unit == "ratio" else rupiah(value)


def change_text(change: float | None, unit: str) -> str | None:
    if change is None or not math.isfinite(change):
        return None
    return points(change) if unit == "ratio" else relative(change)


def numbers_in(text: str) -> set[str]:
    """Numeric tokens of a text, normalised (sign dropped, "1.234,5" kept as written). Numbers glued to a word,
    such as the 2 of "Kol-2" or "ke-2", are not counted."""
    return {token.lstrip("+-−") for token in NUMBER.findall(text.replace("Rp", "Rp "))}
