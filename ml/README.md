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

All daily tables are long and key-only: `Kode uker`, then `TANGGAL` (YYYY-MM-DD) and `NILAI`, one row per
series and calendar day **2025-01-01 – 2026-10-31** (669 days), sorted by series then date. A per-office table
has 130 × 669 = 86,970 rows. Office metadata is not repeated there: join on `Kode uker` with
`meta/uko_profile.csv`, the office lookup. `datagen.layout.to_wide` pivots a table back to one column per day and
`with_office_meta` joins the metadata back.
Monetary values are whole Rupiah; ratios and rates are decimal fractions (`0.0153` = 1.53%).
A ratio that does not apply is written as `NaN` (never 0): COC of a Kantor Kas (no loans), COF of a Regional
Office (no deposits), CIR when NII <= 0, BOPO when operating income <= 0, and every ratio before an office opens.
`pd.read_csv` reads `NaN` as missing, so it is skipped by `mean()` / `median()`.

| Folder | Files | Content |
| ------ | ----- | ------- |
| `data/dpk/` | 11 | End-of-day deposit balances: Tabungan, Giro, Deposito, CASA, DPK — IWS / NWS / Corp |
| `data/loan/` | 15 | Outstanding (OS), Kol-2 and NPL × Total / Mikro / Small / Konsumer / Medium |
| `data/finance/` | 7 | Year-to-date P&L components (reset to 0 every 1 January), used to compute the ratios |
| `data/ratio/` | 1 | COF, COC, CIR, BOPO per office (`Kode uker, INDIKATOR_RASIO, TANGGAL, NILAI`) |
| `data/rates/` | 1 | BI-Rate scenario, FTP, deposit rates and loan yields (bank-wide; `INDIKATOR, TANGGAL, NILAI`) |
| `data/meta/` | 1 | `uko_profile.csv`: office lookup, one row per office: metadata columns, scenario (ground truth for evaluating clustering) and opening date |
| `data/rkap/` | 2 | **Synthetic** monthly RKAP targets for DPK IWS, DPK NWS and Total OS: `rkap_area_bulanan.csv` per area (`NAMA AREA, INDIKATOR, BULAN, TARGET`) and `rkap_uko_bulanan.csv` per office (`Kode uker, INDIKATOR, BULAN, TARGET`); `BULAN` is YYYY-MM |

The two RKAP tables are the only ones besides the profile that are not daily. RKAP is a plan set before the
year starts, so it ignores each office's scenario: every area gets a planned annual growth per metric and year drawn
uniformly from 8–12% (own random stream, so the other tables do not change). The target for month m is the area's
balance on 31 Dec of the year before (1 Jan 2025 for 2025) × (1 + growth)^(m/12). Replace it with the real RKAP at
handover. `rkap_uko_bulanan.csv` splits each area target over the area's offices by their share of that base
balance (whole Rupiah, the rounding leftover going to the largest office), so the office targets add up exactly to
the area target. An office with no base balance gets no row: a Kantor Kas for Total OS, and an office not open yet at
the base date (no 2025 target for offices opened during 2025). The backend uses the area table for the area totals and
the office table for each unit (KPI cards, area grid, unit comparison).

Metadata columns (in `uko_profile.csv` only): `Kode uker, NAMA_UKER, TIPE KANTOR, Kode Cabang, NAMA_CABANG, NAMA AREA,
Region Lengkap, Status`.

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
| BOPO | `beban_operasional / pendapatan_operasional` (> 100% = expenses exceed income) | lower |

Healthy UKO are calibrated against BRI's published FY2025 figures and the regulatory framework
(`scripts/datagen/benchmarks.py`, checked in `reports/dataset_validation.md`):

| Ratio | Regulation / benchmark | Healthy range used |
| ----- | ---------------------- | ------------------ |
| NPL gross | rated by supervisory judgement, no numeric cut-off (POJK 4/POJK.03/2016, SEOJK 14/SEOJK.03/2017); BRI 3.07–3.29%, industry 2.05% | 1.5–3.5% |
| Kol-2 | no regulatory limit; BRI SML 5.15% (1H25) | 3.0–6.5% |
| BOPO | > 100% = expenses exceed income; customary market cut-off ≤ 94% (old SE BI 6/23/DPNP matrix, revoked); BRI 71.50% | 65–85% |
| COF | no regulatory limit; BRI 2.87% | 2.0–3.5% |
| COC | no regulatory limit; BRI 9M25 3.3%, 2026 guidance 2.9–3.2% | 2.0–3.5% |
| CIR | no regulatory limit; BRI 38.92% (opex / operating income) | 35–55% |

Regulatory status: SE BI 6/23/DPNP (2004) is no longer in force (replaced in 2011 and, since OJK took over,
by POJK 4/POJK.03/2016 + SEOJK 14/SEOJK.03/2017). The former "NPL net > 5% = intensive supervision" rule of
POJK 15/POJK.03/2017 was revoked by POJK 5 Tahun 2024 (Pasal 139), which no longer uses a fixed NPL trigger.
The `kredit_memburuk` scenario therefore uses an internal stress level: NPL gross ends above 5% and above twice
the healthy median. It is labelled as a dataset convention, not a regulatory threshold.

`beban_operasional = beban_bunga + beban_nonbunga + beban_ckpn`; `pendapatan_operasional = pendapatan_bunga +
fee_based_income`. `pendapatan_bunga` includes net funds transfer pricing (FTP) on the gap between DPK and loans,
which gives deposit-only offices a real NII. For KC konsol / area / region, **sum the components and balances
first, then compute the ratio**; don't average office ratios.

## How the data is generated

- **Accumulating, lognormal balances:** `saldo(t) = saldo(t-1) × exp(r_t)` (geometric Brownian motion) on business
  days only. Office sizes are lognormal.
- **Volatility clustering & fat tails:** `r_t` uses GARCH(1,1) volatility and standardized Student-t shocks, plus
  compound-Poisson jumps (large for corporate funds, small for retail). A jump feeds back into the GARCH variance
  and a high variance makes the next jump more likely, so large moves cluster instead of hiding the clustering.
  Validated with the autocorrelation of abs(return) and a Ljung-Box test per series. Corporate balances
  mean-revert to trend.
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
- **Credit quality:** Kol-2 / NPL ratios = scenario path (smooth S-curves at random dates) plus a slow,
  mean-reverting logit deviation; NPL lags Kol-2. CKPN = provisions for new defaults + the change in the
  stage-based allowance, re-estimated at each month end and built up evenly over the next month.
- **Daily accrual (no posting spikes):** non-interest opex accrues every calendar day (fixed costs evenly, variable
  costs with noise), one-off costs are amortised over 90 days, interest and CKPN accrue daily. YTD ratios are
  therefore stable from the first days of January.
- **Different case per UKO:** each office gets a scenario (`sehat`, `tumbuh_agresif`, `dana_mahal`,
  `kredit_memburuk`, `pemulihan`, `korporat_volatil`, `tidak_efisien`, `dpk_menurun`) plus its own random
  parameters; every area mixes at least 4 scenarios. Opex is set so CIR starts near the scenario target
  ("ratio first"), then moves with rates, volumes and credit quality.

## t+1 forecast

`scripts/run_forecast.py` predicts the next day of every dashboard trend series per UKO (DPK IWS/NWS and its
products, OS per segment, KOL2/NPL as % of OS, CKPN), with a 10–90% range. Three models share one interface
(`scripts/forecast/models.py`):

| Model | What it is | Training |
| ----- | ---------- | -------- |
| `chronos` | [Chronos-Bolt-Small](https://huggingface.co/amazon/chronos-bolt-small), a pretrained time-series model (~48M parameters, CPU) | none: zero-shot, so it is not fitted to the synthetic data |
| `ewma` | last value + EWMA drift of daily changes, EWMA volatility band | none |
| `naive` | tomorrow = today, band from recent daily changes | none |

With `--model auto` (default) every available model is backtested on the last 28 days (each day predicted from
the history before it) and the lowest-WAPE model is used per series; ties go to the simpler model. The result
is written to `reports/forecast_evaluation.md`. On the synthetic data `naive` wins most series, because the
generator's daily moves are close to a random walk; rerun the backtest on real data at handover and keep
whichever model wins there. `--post` replaces the forecasts held by the backend (`POST /api/ingest/forecasts`).

Chronos needs PyTorch, so it has its own `requirements-forecast.txt` and `Dockerfile.forecast` (weights baked in,
~1 GB RAM while running). Run it off the 2 GB staging host (a laptop or CI runner) and post to staging's ingest
URL; without the Chronos packages the job still runs with `ewma`/`naive`. In Docker:
`docker compose --profile jobs run --rm --build forecast`.

## Early Warning System

`scripts/run_ews.py` recomputes every alert from the CSVs, rewrites `reports/ews_evaluation.md` and, with
`--post`, replaces the alerts held by the backend. It uses `requirements-ews.txt`, kept apart from
`requirements.txt` so the generator's pinned packages never change. In Docker, run
`docker compose --profile jobs run --rm --build ews`. Nothing schedules it yet: run it after new data arrives.

Metrics per UKO, on business days: the growth metrics DPK IWS, DPK NWS and Total OS, the risk metrics NPL and KOL2
as a share of Total OS (spec "4. EWS Calculations"), plus trailing 30-day CoF, CoC, CIR and CKPN built from daily
accruals, because year-to-date ratios restart in January and react too slowly. Kantor Kas have no loan metrics.
Regional Offices are not monitored.

| Rule | Condition | Severity |
| ---- | --------- | -------- |
| `history` | Growth or risk metric more than 1σ from the mean of its previous 12 months, in the adverse direction (below μ for growth, above μ for risk) | warning; critical beyond 2σ |
| `band` | Adverse log return of at least 2σ on both EWMA (λ = 0.94) and rolling std (n = 30), using volatility up to the day before | warning; critical at 3σ |
| `drift` | CoF, CoC > 3.5%, CIR > 55%, NPL > 3.5%, Kol-2 > 6.5% for 10 business days | warning; critical for NPL > 5% |
| `drift` | 20-day average of DPK or Kredit more than 5% below its 60-day peak | warning; critical above 10% |
| `regime` | GARCH(1,1) conditional variance above the 95th percentile of its own past | info |
| `forecast` | On day T-1, an office still inside a drift limit has at least a 50% chance of crossing it on day T | warning |

The forecast treats tomorrow's value as lognormal around today's, shifted by the 10-day trend, with GARCH's next-day
variance (EWMA where GARCH cannot fit). It can warn about limits being approached; sudden shocks and their direction
stay unpredictable. `reports/ews_evaluation.md` backtests it.

`history` follows the spec's status levels: Normal, Warning beyond μ ∓ 1σ, Critical beyond μ ∓ 2σ, with μ and σ
taken from the office's own 12 months before the day, so stable series such as DPK NWS react to smaller moves than
volatile corporate DPK. Its severity is the level on the alert's latest day. The spec's other half, achievement
against the monthly RKAP target (warning below 100%, critical below 85%), is not implemented yet: per-office
RKAP targets now exist (`data/rkap/rkap_uko_bulanan.csv`, synthetic), but EWS does not use them; the `drift` limits stand in for the maximum NPL and KOL2.

Limits are internal assumptions taken from the healthy ranges above, not regulation. `band` catches sudden shocks
and fires at about the same rate in every scenario; `drift` is what separates deteriorating offices. An alert
shows only while it holds on the latest data date, so it clears by itself on recovery; past DPK shocks
remain as red dots on the chart. CKPN `band` alerts are dropped on days CoC alerts too. GARCH fits
differ slightly between operating systems, so `regime` counts can vary by a few alerts; other rules do not.

## Anomaly clustering

`scripts/run_clustering.py` groups the 128 UKO by their anomaly pattern on CIR, CoC, CoF, BOPO, CKPN, DPK and
Kredit, and writes `models/anomaly_clustering.json` (the trained model), `reports/clustering_assignments.csv`
(one row per UKO) and `reports/clustering_evaluation.md`. It uses `requirements-clustering.txt` (not needed by
Docker). From the repo root:

```bash
pip install -r ml/requirements-clustering.txt
python ml/scripts/run_clustering.py               # latest date; --as-of YYYY-MM-DD for an earlier position, --k N to force k
```

The approach is hybrid rules + K-Means:

1. **Features** per UKO, cut by date from the raw daily CSVs (a source that does not cover a window fails
   loudly). The current condition is the last 90 calendar days (`RECENT_DAYS`): CIR, CoC, CoF and BOPO are
   computed once from components summed over that window; CKPN is the log change of the provision rate of
   that window against the 180 days just before it. DPK and Kredit are the log growth of the last 30 days'
   mean balance against a stable baseline, the 90-day mean centred on the same days a year earlier, so a
   one-off spike last year does not become a base effect.
2. **Anomaly score (rules):** robust z against all UKO, `(value − median) / (MAD × 1.4826)`, adverse direction
   only, clipped to 0–6. ≥ 1 is an anomaly (warning), ≥ 2 critical, the same 1σ / 2σ levels as the EWS
   `history` rule. The worst cases score 6 directly: a denominator ≤ 0 (net interest income or operating income
   ≤ 0 for CIR / BOPO, no loans left for CoC), a DPK / Kredit balance that is 0 on the position date
   from a positive baseline (even if its 30-day mean is not 0 yet), and CKPN provisions that turn positive
   from a baseline ≤ 0. Only
   metrics that do not apply score 0: lending metrics (`lending_only`) at Kantor Kas or at offices without
   loans since the start of the baseline, and metrics whose window starts before the office opened.
3. **Clustering:** K-Means on the score vectors. Without `--k`, k is the highest silhouette within 4–10 among
   the k whose clusters name every metric that is critical at ≥ 5 UKO (silhouette alone is nearly flat and
   would fold a common anomaly type into Normal). With `--k`, only that k is fitted.
4. **Labels (rules):** centres with every score < 1 are merged into one "Normal" cluster (id 0); the other
   centres become anomaly clusters, mildest first, named after up to 3 metrics whose centre score is ≥ 1
   (e.g. "CIR tinggi, BOPO tinggi"); their urgency is the level of the highest centre score. Every assignment
   comes from `predict`, so the sizes in the JSON match the CSV.
5. **Assignment (`predict`):** the nearest centre, unless that cluster names none of the office's critical
   metrics (score ≥ 2; Normal names none). Then the office goes to the nearest anomaly cluster naming its worst
   critical metric (then the next), or to the nearest anomaly cluster if none does. K-Means only forms clusters
   for anomaly patterns common enough in the training data, so without this rule an office with one extreme
   but rare anomaly (e.g. loans falling to zero) would be labelled "Normal" (#101). A critical office is never
   in Normal; `distance` in the CSV is to the centre of the cluster the office is in.

The model JSON keeps the median / scale per metric and the K-Means centres of each cluster, so
`ClusterModel.load(...).predict(features)`
assigns new data without refitting. Each cluster also carries its members' median values, which the LLM
summary (#77) uses as `cluster_median`. Scenarios are used only to evaluate (adjusted Rand index, and the
share of each scenario whose planted anomaly shows up), never as input. The `SKENARIO` column of
`meta/uko_profile.csv` is optional: real data has no such ground truth, and when the column is missing or
every cell is blank `run_clustering.py` trains and
writes the same model and assignments, and the report says there is no scenario evaluation instead of showing
one. When only some cells are filled, the evaluation uses just the offices that have a scenario and the report
says how many.

### Serving the clusters

`scripts/post_clustering.py` loads the committed model, assigns every UKO at the latest date (or `--as-of`)
with `predict` (no refit) and posts the run to the backend's `POST /api/ingest/clusters` with `INGEST_API_KEY`
as `X-Api-Key`. The backend aggregates and groups the latest run per jurisdiction, area and UKO (see
`backend/README.md`). Docker runs it as the `clustering` job:

```bash
docker compose --profile jobs run --rm --build clustering
python ml/scripts/post_clustering.py --output payload.json   # locally: only write the payload
```

Re-run it whenever `ml/data` or the committed model changes.

## LLM summary and recommendations

`scripts/run_llm.py` writes, per UKO, a summary, one insight per metric with its urgency and trend, and up to 3
recommendations (the #77 output contract), and with `--post` sends each as a recommendation run to
`POST /api/ingest/runs` (addressed by `ukoCode`). **Every number is computed by code; the LLM only interprets.**

With `--post`, the job does not regenerate a UKO whose checks are unchanged (`scripts/llm/signature.py`). Each run
carries a signature of its cluster, active EWS alerts (metric, rule, severity), metric urgencies and model; the job
reads the current signatures from `GET /api/ingest/runs/signatures` and calls the LLM only for UKO with no run yet,
a changed signature, or a run from an earlier month (so the quoted numbers refresh at least monthly). UKO without
an operational user are skipped, a template fallback stores no signature (it is retried next time), and an
unreachable backend means every UKO runs. `--force` regenerates all. On the synthetic data, 100 of 128 UKO keep
their run from 29 to 30 Oct 2026; over a week, 22–56% need a new one per day, mostly from band and 1σ history
alerts starting or ending. `tests/test_continuity.py` checks a new day of data end to end: a normal day keeps
every alert and raises none, a volatile day raises one critical alert for the office it hits and reruns only that
UKO, and the alert ends after a calm day while keeping its detection date.

```bash
pip install -r ml/requirements-llm.txt
ollama pull qwen2.5:7b-instruct                                        # once; Ollama must be running
python ml/scripts/run_ews.py --output ml/reports/ews_alerts.json       # EWS alerts for the input (optional)
python ml/scripts/run_llm.py --ews-alerts ml/reports/ews_alerts.json --uko 1027 1094
python ml/scripts/run_llm.py --provider template                       # no model: rule-based text, same contract
```

In Docker (profile `llm`, not started by a plain `docker compose up`):

```bash
docker compose --profile llm up -d ollama
docker compose exec ollama ollama pull qwen2.5:7b-instruct
docker compose --profile llm run --rm llm                              # EWS -> LLM -> backend, for LLM_UKO_CODES
```

`OLLAMA_URL`, `OLLAMA_MODEL` and `LLM_UKO_CODES` come from `.env` (see `.env.example`); set
`OLLAMA_URL=http://host.docker.internal:11434` to use an Ollama installed on the host instead.
`OLLAMA_TIMEOUT_SECONDS` (default 300) bounds each model call; raise it on a CPU-only host. On staging the job
runs on a GitHub runner after each deploy (`.github/workflows/llm-staging.yml`, see `docs/staging-deployment.md`):
the 7B model needs about 6 GB RAM, more than the 2 GB VPS has. With `--input-hash` the last run of a delivery whose
runs were all accepted carries the hash, so the workflow skips a rerun on unchanged inputs. The two skips stack:
the hash skips the whole job when nothing changed, the signatures skip single UKO when the data moved but their
checks did not; UKO skipped that way keep a current run, so the hash goes on the last UKO actually generated.

**Pipeline.**

1. **Input builder** (`llm/inputs.py`, `llm/metrics.py`): per metric (DPK, Kredit, NPL, Kol-2, CKPN, CoF, CoC,
   CIR, BOPO) the value on `as_of` (ratios and CKPN over the trailing 30 days), the MoM change (same day a
   month earlier) and YTD change (vs 31 December), the median and rank inside the UKO's anomaly cluster
   (`models/anomaly_clustering.json`), and the EWS alerts active or seen in the last 30 days. Lending metrics
   are left out for offices that do not lend. The code also decides each metric's **urgency** (anomaly score
   ≥ 1σ / 2σ, EWS ceilings, EWS alert severity) and **trend** (MoM change against the good direction), and
   states each value's position against the cluster median, and turns every number into an Indonesian display string ("4,2%", "+0,6 pp", "Rp1,23 T"). The model sees only
   those strings (`llm_view`), never raw floats.
2. **Prompt** (`llm/prompt.py`): Indonesian system rules, one few-shot example, the UKO input. The input lists
   up to 8 actions of the operational playbook (`kandidat_tindakan`, see below) that fit the UKO, most relevant
   first; the model copies its recommendations from them. Each metric also carries a standard action
   (`contoh_tindakan`, `llm/config.py` `ACTIONS`), used only when no playbook action fits.
3. **Model** (`llm/clients.py`): Ollama `/api/chat` with `format` = a JSON schema of the text only (constrained
   decoding): one required insight per metric key, a summary and recommendations; identifiers, urgency and
   trend are added by code (`from_model`). Temperature 0.2, fixed seed.
4. **Validation and retry** (`llm/schema.py`, `llm/generate.py`): schema check, priorities 1..n, every number in the text must appear in the input, and it must be used
   correctly (`llm/consistency.py`): "di atas / di bawah median" must match the code's comparison, a "batas" must
   be the metric's EWS ceiling (given to the model as `batas_ews`), a MoM / YTD change must be that metric's own change with its unit, an EWS alert may be
   mentioned only for a metric that has one, and the trend word must match the computed trend. A rejected answer
   is sent back with the errors, up to 3 attempts; then the rule-based template (`TemplateClient`) is used and
   the run is tagged `+template-<prompt version>`. Urgency and trend are always reset to the computed values.
5. **Ingestion** (`llm/ingest.py`): one run per UKO, its cluster as the run cluster, recommendations ranked by
   priority (`baseScore` 5, 4, 3); the full input and output are stored in the run's `metrics` for audit. UKO
   without an active operational user are rejected by the backend and skipped.

**Playbook** (`llm/playbook.py`). `ml/playbook/actions.yaml` (#108) holds the operational actions, each with
its metrics (the first is the main one), an optional `pattern` such as `"kol2_ratio worsening + npl_ratio stable"`
(trend `improving` / `stable` / `worsening`, or level `warning` / `critical`, where warning also matches
critical), the office types it applies to, and its public sources (`ml/corpus/manifest.csv`). Loading checks every
entry (known metrics, pattern metrics among the metrics, at most 160 characters, no numbers but 1–10, sources in
the manifest) and fails listing the invalid ones. An action fits a UKO when its office type is listed, one of its
metrics is in the input and its pattern holds; without a pattern, its main metric must be warning or critical.
Fitting actions are ranked: first the best per main metric (so the top three cover different problems), each pass
by the main metric's urgency, then worsening before stable before improving, then the more specific pattern. The
template recommends the top three (only those about a warning / critical metric when the UKO has one).

**Fine-tuning dataset** (`llm/finetune.py`, `scripts/build_finetune_dataset.py`). One chat example per UKO per
month-end (`--period week` for one per week, about four times more but neighbouring weeks are much alike):
the system prompt, the UKO input (`llm_view`) and the answer, without the few-shot example, exactly as a
fine-tuned model will be prompted (`build_messages(few_shot=False)`). Answers come from `generate`, so they pass
the production validator: the rule-based template by default (playbook recommendations, plain wording), or a
model with `--provider ollama` (inputs it keeps failing are dropped and counted as `rejected`). Offices are split
by UKO into train / val / test (80 / 10 / 10, fixed seed), so the test set holds offices never seen in training.
The feature windows need a year of history, so on `ml/data` the dataset starts in March 2026 (8 month-ends,
1 024 examples; 36 weeks, 4 608 examples); the longest example is about 19 000 characters, within the
8 192-token context. EWS alerts come from one `run_ews.py --output` run over the whole history; on an earlier
date an alert counts if it was detected by then, and as active if it was still seen after it.

```bash
python ml/scripts/run_ews.py --output ml/reports/ews_alerts.json
python ml/scripts/build_finetune_dataset.py --ews-alerts ml/reports/ews_alerts.json   # -> ml/finetune/data/
```

Writes `train.jsonl`, `val.jsonl`, `test.jsonl` (`{"messages": [...], "meta": {...}}` per line) and
`stats.json` (counts, dates, attempts, most used recommendations) to `ml/finetune/data/`, which is not committed.

**Fine-tuning and evaluation** (`scripts/finetune/`, `scripts/train_lora.py`, `llm/evaluation.py`,
`scripts/evaluate_llm.py`). A LoRA adapter on every attention and MLP projection of Qwen 2.5 7B Instruct (r 16,
alpha 32, 2 epochs, learning rate 2e-4, effective batch 8), trained with the loss on the answer only: the prompt is
rendered by the model's own chat template exactly as at inference, and examples longer than `--max-length`
(8 192 tokens) are skipped, never cut. `--quantize-4bit` (QLoRA) fits the 7B model in about 16–24 GB of GPU
memory; check the whole pipeline first on any machine with the 0.5B model. The adapter, tokenizer and
`train_meta.json` (settings, data counts, losses, device, time) go to `ml/finetune/adapter/`, not committed.
The evaluation answers a split again through `generate` (same validator, retries and inputs as production; inputs
are rebuilt and must equal the stored prompts) and reports, per client: valid on the first attempt, valid within 3
attempts (the rest would fall back to the template), recommendations copied from the playbook candidates, overlap
with the dataset's recommendations, the same priority-1 recommendation, and seconds per example.

```bash
# GPU machine: PyTorch for its CUDA first (see the file; a PyTorch image already has it), then
pip install -r ml/requirements-finetune.txt
python ml/scripts/train_lora.py --base-model Qwen/Qwen2.5-0.5B-Instruct --limit 4 --max-steps 2   # pipeline check
python ml/scripts/train_lora.py                    # Qwen 2.5 7B in bf16, 40 GB+ GPU (add --quantize-4bit for 16–24 GB)
python ml/scripts/evaluate_llm.py --provider hf --ews-alerts ml/reports/ews_alerts.json            # base, few-shot
python ml/scripts/evaluate_llm.py --provider hf --ews-alerts ml/reports/ews_alerts.json \
    --adapter ml/finetune/adapter --no-few-shot                                                  # fine-tuned
```

The dataset, adapter and evaluation are made on the GPU machine and are not committed, so copy the code there
without `.env` or credentials (`git archive --format=tar.gz -o capstone-ml.tar.gz HEAD ml`, then `scp`), run inside
`tmux` (it survives a dropped SSH session), and download `ml/finetune/adapter/` and `ml/finetune/eval/` before the
machine is stopped: a rented instance without a volume loses its disk. `--provider hf` for both sides keeps the
decoding the same (greedy, no schema), so the comparison is fair; `--provider ollama` is the production setup with
the schema. The first run is reported in `reports/finetune_evaluation.md`.

Results go to `ml/finetune/eval/<client>-<split>.json` (summary plus every judged example). The template scores
full marks by construction (it is the teacher); the comparison that matters is base Qwen against the fine-tuned
adapter on the test UKO. The Transformers client decodes greedily without the JSON schema, so a malformed answer
counts against the model; serving the adapter in Ollama (merge, convert to GGUF, Modelfile) is a later step.

**Model choice.** Candidates compared for Indonesian quality, cost, structured output and where data goes:

| Candidate | Indonesian | Cost | Structured output | Data / deployment |
| --- | --- | --- | --- | --- |
| **Qwen 2.5 7B Instruct (Ollama)** ✅ | good, multilingual training | free, CPU/GPU of the host | JSON schema via `format` | stays on our server |
| Llama 3.1 8B Instruct (Ollama) | fair, weaker than Qwen in Indonesian | free | JSON schema via `format` | stays on our server |
| Gemini API | very good | free tier, then per token | native JSON schema | sent to Google |
| Claude API | very good | per token | tool use / JSON | sent to Anthropic; the team agreed not to put Claude on the VPS |

**Approach.** Prompting with one few-shot example plus schema-constrained decoding; the output shape is enforced
by the schema and the validator. Fine-tuning (LoRA) uses the dataset above: there is still no set of expert-written
summaries, so with the template as the teacher the model learns the validated format and the playbook ranking,
while the wording stays as plain as the template's. The adapter keeps the provider swappable (`OLLAMA_MODEL`, or a
new client class).

## Exploratory data analysis

`notebooks/eda.ipynb` explores every dataset (structure, data quality, DPK, loans, ratios, rates, seasonality,
time-series properties, hierarchy correlation, scenarios, outliers) and ends with modelling implications.
`reports/eda_summary.md` summarises the findings; the figures are written to `reports/eda/figures/`.
The logic lives in `scripts/eda/` so it can be reused; the notebook only calls it and explains the results.
It uses `requirements-eda.txt` (not needed by Docker). From the repo root:

```bash
pip install -r ml/requirements-eda.txt
jupyter nbconvert --to notebook --execute --inplace ml/notebooks/eda.ipynb   # or open it in VS Code / Jupyter
```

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
    ├── layout.py          # long key-only CSV <-> wide frame, metadata join from the profile
    ├── datasets.py        # simulation -> published tables
    ├── validation.py      # checks & statistics
    └── report.py          # Markdown report
scripts/eda/
├── data.py                # long CSV -> date x office frames, NaN before opening
├── stats.py               # descriptive stats, returns, ACF, ADF, hierarchy correlation, outliers
├── analysis.py            # integrity checks, compositions, calendar effects, Kol-2 -> NPL lag, scenarios
└── plots.py               # chart style, palette, formatters, chart builders
scripts/clustering/
├── config.py              # windows, score levels, k range, metric catalogue
├── features.py            # metric values per UKO at one date, date-based windows on the raw CSVs
├── scoring.py             # robust z anomaly scores (rule layer)
├── model.py               # K-Means, k by silhouette, rule-based labels, JSON model
├── evaluate.py            # comparison with the scenario ground truth
└── report.py              # Markdown report
scripts/run_clustering.py  # CLI: train + write model, assignments, report
scripts/llm/
├── config.py              # model settings, metric catalogue of the LLM input, allowed values
├── formatting.py          # Indonesian display strings, number extraction
├── metrics.py             # metric values on a date, MoM / YTD changes
├── inputs.py              # input builder: cluster stats, EWS alerts, urgency, trend, LLM view
├── prompt.py              # system prompt, few-shot example, retry message
├── playbook.py            # operational playbook: load + check, fit and rank actions per UKO
├── clients.py             # Ollama adapter, rule-based template
├── schema.py              # output schema, validation, normalisation
├── consistency.py         # numbers used correctly: median comparison, limits, MoM / YTD
├── generate.py            # ask -> validate -> retry -> template fallback
├── ingest.py              # backend /api/ingest/runs payload
├── finetune.py            # fine-tuning dataset: chat examples per UKO and date, split by UKO
└── evaluation.py          # a model on a dataset split: validator pass rate, agreement with the dataset
scripts/finetune/          # LoRA training (needs requirements-finetune.txt; not in Docker)
├── config.py              # training settings
├── data.py                # chat examples -> token ids, loss on the answer only
├── train.py               # model + LoRA adapter + Trainer, saved adapter
└── hf_client.py           # Transformers model (+ adapter) as an llm Client, for evaluation
scripts/run_llm.py         # CLI: build inputs, generate, write, post
scripts/build_finetune_dataset.py # CLI: train / val / test JSONL for fine-tuning
scripts/train_lora.py      # CLI: train the LoRA adapter
scripts/evaluate_llm.py    # CLI: evaluate a model on a split
scripts/post_clustering.py # CLI: assign with the committed model + post to the backend
notebooks/eda.ipynb
tests/test_datagen.py, tests/test_ews.py, tests/test_ews_thresholds.py, tests/test_eda.py, tests/test_clustering.py,
tests/test_clustering_validation.py, tests/test_post_clustering.py, tests/test_llm.py, tests/test_llm_finetune.py,
tests/test_finetune.py
```

The CI job `ML unit tests (EWS thresholds)` runs the whole `ml/tests` suite on every pull request and on
`main`, and the staging deploy waits for CI. `tests/test_ews_thresholds.py` pins the limits in
`scripts/ews/config.py` and checks each rule on both sides of them, so changing a threshold means updating
`EXPECTED_LIMITS` in that test in the same change.

`tests/test_clustering_validation.py` checks the trained clustering as a whole: retraining on `ml/data` must
reproduce the committed `models/anomaly_clustering.json`, `reports/clustering_assignments.csv` and
`reports/clustering_evaluation.md` (floats within 1e-6), so re-run `scripts/run_clustering.py` and commit its
outputs whenever the clustering code or the data change. It also checks the model rules (k choice, one Normal
cluster, labels and urgency from the centres, nearest-centre assignment with the critical-metric rule, no
critical office in Normal), stability (same result twice, ≥ 95%
of the offices keep their main anomaly when the input order is shuffled), planted worst-case metrics moving a
healthy office to a matching cluster, quality gates against the scenarios (`MIN_ARI`, `MIN_NMI`,
`MIN_DETECTION_*`, a margin below the report) and the CLI end to end. A deliberate drop in quality means
lowering a gate in the same change, with the reason.

Office counts, `--k` bounds and `--as-of` dates are read from the data, so the suite also runs on another
dataset. The quality gates are baselines for the synthetic `ml/data` only (`BASELINE_DATASET`: position date and
number of UKO); on any other dataset they skip and ask for new baselines. Without a `SKENARIO` column in
`meta/uko_profile.csv` only the scenario checks (`ScenarioQualityTest`) skip; the report and CLI tests still
run, and a CLI test trains on a copy of `ml/data` without the scenario columns and checks that it gives the same
model and assignments (likewise with the columns present but blank, or blank for some offices only). The
unit tests that need a planted scenario skip when it is missing.

Each simulation stage has its own random stream (`datagen.RNG_STREAMS`), so changing one stage does not alter
the random numbers of the others. Reuse the generator via `datagen.simulate()` / `generate_all()` /
`write_datasets()` / `read_datasets()`.
