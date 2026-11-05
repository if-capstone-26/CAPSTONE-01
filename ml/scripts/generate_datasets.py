"""Generate the dummy daily banking datasets into ml/data/.

Usage (from the repo root):
    python ml/scripts/generate_datasets.py           # (re)write ml/data/{dpk,loan,ratio}/*.csv
    python ml/scripts/generate_datasets.py --check   # verify committed CSVs match the generator
"""

from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

from datagen import generate_all, write_datasets
from datagen.config import SEED

DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parent.parent / "data"


def read_normalized(path: Path) -> bytes:
    """File bytes with CRLF folded to LF, so Git's autocrlf checkout doesn't cause false mismatches."""
    return path.read_bytes().replace(b"\r\n", b"\n")


def find_mismatches(expected_dir: Path, actual_dir: Path, relative_paths: list[str]) -> list[str]:
    """Relative paths that are missing in actual_dir or whose content differs from expected_dir."""
    mismatches = []
    for relative_path in relative_paths:
        actual = actual_dir / relative_path
        if not actual.is_file() or read_normalized(actual) != read_normalized(expected_dir / relative_path):
            mismatches.append(relative_path)
    return mismatches


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="default: ml/data")
    parser.add_argument("--seed", type=int, default=SEED, help=f"random seed (default: {SEED})")
    parser.add_argument("--check", action="store_true", help="compare instead of writing; exit 1 on mismatch")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    datasets = generate_all(seed=args.seed)

    if args.check:
        with tempfile.TemporaryDirectory() as tmp:
            write_datasets(datasets, Path(tmp))
            mismatches = find_mismatches(Path(tmp), args.output_dir, list(datasets))
        if mismatches:
            print(f"{len(mismatches)} file(s) differ from the generator output:")
            for relative_path in mismatches:
                print(f"  {relative_path}")
            return 1
        print(f"OK: {len(datasets)} CSV files in {args.output_dir} match the generator (seed {args.seed}).")
        return 0

    for path in write_datasets(datasets, args.output_dir):
        print(f"wrote {path.relative_to(args.output_dir)} ({path.stat().st_size / 1024:.1f} KB)")
    print(f"{len(datasets)} CSV files written to {args.output_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
