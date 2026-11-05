# ML datasets

Dummy daily banking data for the UKO dashboard, Early Warning System and recommendation system.
Every CSV in `data/` is produced by `scripts/generate_datasets.py` and is reproducible (seed `42`).

## Regenerate

Requires Python 3.9+. From the repo root:

```bash
python -m venv ml/.venv
ml/.venv/Scripts/activate          # Windows; use `source ml/.venv/bin/activate` on macOS/Linux
pip install -r ml/requirements.txt

python ml/scripts/generate_datasets.py           # writes ml/data/{dpk,loan,ratio}/*.csv
python ml/scripts/generate_datasets.py --check   # verifies the committed CSVs match (exit 1 if not)
```

Options: `--output-dir <dir>` (default `ml/data`), `--seed <n>` (default `42`).
If you change the generator, regenerate and commit the CSVs in the same change, then run `--check`.

## Datasets

| Folder | Files | Content |
| ------ | ----- | ------- |
| `data/dpk/` | 11 | Deposits (DPK): Tabungan, Giro, Deposito, CASA, DPK — IWS / NWS / Corp |
| `data/loan/` | 15 | Loans: OS, KOL2, NPL × Total / Mikro / Small / Konsumer / Medium |
| `data/ratio/` | 1 | Financial ratios COF, COC, CIR, BOPO (decimal fractions, one row per office × indicator) |

- **Period:** 2026-01-01 – 2026-10-31 (304 days), wide format: metadata columns, then one column per date.
- **Metadata columns:** `Kode uker, NAMA_UKER, TIPE KANTOR, Kode Cabang, NAMA_CABANG, NAMA AREA, Region Lengkap, Status`.
- **Hierarchy (96 offices):** 2 regions → 6 areas → 12 KC (`CABANG`), each with 2 `KCP`, 3 `UNIT`, 2 `KANTOR KAS`.
- **Products per office type:** `KANTOR KAS` deposits only; `UNIT` adds Mikro & Konsumer loans; `KCP` adds Small; `CABANG` has all, incl. Medium.
- **Risk profiles:** `Sehat`, `Agak Rawan`, `Bermasalah` (higher KOL2/NPL/COC/BOPO, worsening over time, corporate-deposit drops on problematic KCs).

## Code layout

```
scripts/
├── generate_datasets.py   # CLI: generate or --check
└── datagen/
    ├── config.py          # seed, date range, hierarchy shape, constants
    ├── hierarchy.py       # offices + dates
    ├── frames.py          # wide-format DataFrame helpers
    ├── dpk.py             # deposit series
    ├── loan.py            # loan series
    └── ratio.py           # financial ratio series
```

All generators share one RNG stream in a fixed order (`datagen.GENERATORS`): adding draws or reordering changes every
file after that point. Use `generate_all()` / `write_datasets()` from `datagen` to reuse the generator in other scripts.
