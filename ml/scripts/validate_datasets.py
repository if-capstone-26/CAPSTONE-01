"""Validate the datasets in ml/data/ and write ml/reports/dataset_validation.md.

Usage (from the repo root):
    python ml/scripts/validate_datasets.py             # validate committed CSVs, write the report
    python ml/scripts/validate_datasets.py --no-write  # print the summary only
Exits 1 if any check fails.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from datagen import read_datasets
from datagen.bank_calendar import build_calendar
from datagen.report import render_report
from datagen.validation import validate

ML_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ML_DIR / "data"
DEFAULT_REPORT = ML_DIR / "reports" / "dataset_validation.md"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="default: ml/data")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="default: ml/reports/dataset_validation.md")
    parser.add_argument("--no-write", action="store_true", help="don't write the Markdown report")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    result = validate(read_datasets(args.data_dir), build_calendar())
    for check in result.checks:
        print(f"[{'PASS' if check.passed else 'FAIL'}] {check.name}: {check.detail}")
    if not args.no_write:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        with open(args.report, "w", encoding="utf-8", newline="\n") as handle:  # LF on every OS
            handle.write(render_report(result, "ml/data"))
        print(f"report written to {args.report}")
    return 0 if result.passed else 1


if __name__ == "__main__":
    sys.exit(main())
