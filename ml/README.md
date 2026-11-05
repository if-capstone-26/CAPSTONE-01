# ML datasets

Synthetic daily banking data for the UKO dashboard, Early Warning System and recommendation system.
Every CSV in `data/` is produced by `scripts/generate_datasets.py` and is reproducible (seed `42`).
`reports/dataset_validation.md` shows the checks and statistics behind the design (fat tails, volatility
clustering, correlation ladder, rate linkage, scenario separation).

## Regenerate & validate

Requires Python 3.9–3.12 (the pinned numpy 1.26.4 has no build for 3.13+). Always install the pinned
versions from `requirements.txt`: other numpy / pandas versions may produce different random numbers.
From the repo root:

```bash
python -m venv ml/.venv
ml/.venv/Scripts/activate          # Windows; use `source ml/.venv/bin/activate` on macOS/Linux
pip install -r ml/requirements.txt

python ml/scripts/generate_datasets.py           # writes ml/data/**/*.csv
python ml/scripts/generate_datasets.py --check   # committed CSVs match the generator (exit 1 if not)
python ml/scripts/validate_datasets.py           # runs all checks, rewrites ml/reports/dataset_validation.md
python -m unittest discover -s ml/tests          # unit tests
```

Options: `--output-dir <dir>` (default `ml/data`), `--seed <n>` (default `42`).
If you change the generator, regenerate, validate and commit the CSVs and the report in the same change.

## Datasets

All tables are wide format: metadata columns, then one column per calendar day **2025-01-01 – 2026-10-31**
(669 days). Monetary values are whole Rupiah; ratios and rates are decimal fractions (`0.0153` = 1.53%).

| Folder | Files | Content |
| ------ | ----- | ------- |
| `data/dpk/` | 11 | End-of-day deposit balances: Tabungan, Giro, Deposito, CASA, DPK — IWS / NWS / Corp |
| `data/loan/` | 15 | Outstanding (OS), Kol-2 and NPL × Total / Mikro / Small / Konsumer / Medium |
| `data/finance/` | 7 | Year-to-date P&L components (reset to 0 every 1 January), used to compute the ratios |
| `data/ratio/` | 1 | COF, COC, CIR, BOPO per office (one row per office × indicator) |
| `data/rates/` | 1 | BI-Rate scenario, FTP, deposit rates and loan yields (bank-wide) |
| `data/meta/` | 1 | `uko_profile.csv`: scenario per office (ground truth for evaluating clustering) and opening date |

Metadata columns: `Kode uker, NAMA_UKER, TIPE KANTOR, Kode Cabang, NAMA_CABANG, NAMA AREA, Region Lengkap, Status`.

### Hierarchy

- 2 regions × 4 areas; each area has 2 KC (`CABANG`), each with 2 `KCP`, 3 `UNIT`, 2 `KANTOR KAS` → 128 UKO.
- **KC konsol** = the KC row + every row with the same `Kode Cabang`. **Area** = all KC konsol in the area.
  **Region** = all areas + the `REGIONAL OFFICE` row of that region (`NAMA AREA` = `-`).
- Products per office type: KK deposits only; UNIT Mikro & Konsumer; KCP / KC Mikro, Small, Konsumer.
  **Medium is booked only at the Regional Office.**
- 4 offices open during the period (see `TANGGAL_BUKA`); their values are 0 before opening.

### Identities

- DPK: `IWS = korporasi + retail`, `NWS = retail`, `CASA = giro + tabungan`, `DPK = CASA + deposito`
  (tabungan has no corporate part). All identities hold exactly in the CSVs.
- Loans: `total = mikro + small + konsumer + medium`; Kol-2 and NPL are parts of OS.

### Ratios (`finance/` → `ratio/`)

| Ratio | Formula (all P&L items year-to-date) | Better |
| ----- | ------------------------------------ | ------ |
| COF | `beban_bunga × 365/hari / rata-rata DPK` | lower |
| COC | `beban_ckpn × 365/hari / rata-rata total kredit` | lower |
| CIR | `beban_nonbunga / (pendapatan_bunga − beban_bunga)` | lower |
| BOPO | `beban_operasional / pendapatan_operasional` (healthy 70–90%, > 100% = danger) | lower |

Healthy UKO are calibrated against official thresholds and BRI's published FY2025 figures
(`scripts/datagen/benchmarks.py`, checked in `reports/dataset_validation.md`):

| Ratio | Official threshold / benchmark | Healthy range used |
| ----- | ------------------------------ | ------------------ |
| NPL gross | SE BI 6/23/DPNP ≤ 2% rank 1, 2–3% rank 2; POJK 15/2017 NPL net > 5% = intensive supervision; BRI 3.07–3.29%, industry 2.05% | 1.5–3.5% |
| Kol-2 | no regulatory limit; BRI SML 5.15% (1H25) | 3.0–6.5% |
| BOPO | SE BI 6/23/DPNP ≤ 94% rank 1, > 97% rank 5; BRI 71.50% | 65–85% |
| COF | no regulatory limit; BRI 2.87% | 2.0–3.5% |
| COC | no regulatory limit; BRI 9M25 3.3%, 2026 guidance 2.9–3.2% | 2.0–3.5% |
| CIR | no regulatory limit; BRI 38.92% (opex / operating income) | 35–55% |

The `kredit_memburuk` scenario deliberately ends above the 5% NPL supervision threshold.

`beban_operasional = beban_bunga + beban_nonbunga + beban_ckpn`; `pendapatan_operasional = pendapatan_bunga +
fee_based_income`. `pendapatan_bunga` includes net funds transfer pricing (FTP) on the gap between DPK and loans,
which gives deposit-only offices a real NII. For KC konsol / area / region, **sum the components and balances
first, then compute the ratio**; don't average office ratios.

## How the data is generated

- **Accumulating, lognormal balances:** `saldo(t) = saldo(t-1) × exp(r_t)` (geometric Brownian motion) on business
  days only. Office sizes are lognormal.
- **Volatility clustering & fat tails:** `r_t` uses GARCH(1,1) volatility and standardized Student-t shocks, plus
  compound-Poisson jumps (large for corporate funds, small for retail). Corporate balances mean-revert to trend.
- **Hierarchical correlation:** shocks mix national, region, area, KC, office and series factors, so daily changes
  correlate most within one UKO, then KC, area, region, and least across regions.
- **Calendar:** weekends, national holidays and cuti bersama 2025–2026 (SKB 3 Menteri). On closed days retail
  customers keep transacting through ATM / BRImo / QRIS (tabungan at 40%, giro retail at 20% of a business
  day's activity), while corporate funds, deposito and loans don't move (RTGS/SKN and branch processes are
  closed). Payroll at month end, spending early in the month, THR then withdrawals that continue through the
  Lebaran holidays, corporate window dressing at month / quarter / year end, loan disbursement pushes before
  period closes.
- **Interest rates:** BI-Rate follows the actual 2025–2026 decisions (Sep–Oct 2026 assumed unchanged at 5.75%).
  Product rates follow with a lag; rate hikes shift funds from CASA to deposito, raising COF.
- **Interest credited to balances:** accrued daily, credited net of 20% tax — tabungan & giro at month end,
  deposito on each office's monthly placement date.
- **Credit quality:** Kol-2 / NPL ratios follow mean-reverting logit processes around scenario paths (smooth
  S-curves at random dates); NPL lags Kol-2. CKPN = change in stage-based allowance + provisions for new defaults.
- **Different case per UKO:** each office gets a scenario (`sehat`, `tumbuh_agresif`, `dana_mahal`,
  `kredit_memburuk`, `pemulihan`, `korporat_volatil`, `tidak_efisien`, `dpk_menurun`) plus its own random
  parameters; every area mixes at least 4 scenarios. Opex is set so CIR starts near the scenario target
  ("ratio first"), then moves with rates, volumes and credit quality.

## Code layout

```
scripts/
├── generate_datasets.py   # CLI: generate or --check
├── validate_datasets.py   # CLI: checks + Markdown report
└── datagen/
    ├── config.py          # seed, period, hierarchy shape, late openings
    ├── bank_calendar.py   # business days, holidays, period windows, Lebaran
    ├── hierarchy.py       # offices, group ids, opening days
    ├── products.py        # product catalogue, sizes and mix per office type
    ├── rates.py           # BI-Rate path, product rates with lagged pass-through
    ├── benchmarks.py      # official ratio thresholds & BRI benchmarks (calibration targets)
    ├── shocks.py          # hierarchical Student-t shocks, GARCH, jumps
    ├── seasonality.py     # calendar effects
    ├── scenarios.py       # per-office scenarios and parameters
    ├── dpk.py             # deposit simulation + interest crediting
    ├── loan.py            # loan book, Kol-2 / NPL, interest income, CKPN
    ├── finance.py         # P&L components, YTD accumulation, ratios
    ├── frames.py          # DataFrame helpers
    ├── datasets.py        # simulation -> published tables
    ├── validation.py      # checks & statistics
    └── report.py          # Markdown report
tests/test_datagen.py
```

Each simulation stage has its own random stream (`datagen.RNG_STREAMS`), so changing one stage does not alter
the random numbers of the others. Reuse the generator via `datagen.simulate()` / `generate_all()` /
`write_datasets()` / `read_datasets()`.
