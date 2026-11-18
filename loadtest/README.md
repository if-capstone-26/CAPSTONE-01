# Load test endpoint (k6)

Load test untuk endpoint baca BAB 4 dengan [k6](https://grafana.com/docs/k6/) lewat image Docker resmi
`grafana/k6:1.0.0`. Test ini **tidak** ikut `npm test` maupun CI.

Aturan:
- Hanya terhadap stack lokal. `BASE_URL` hanya boleh mengarah ke `localhost`, `127.0.0.1`, `backend`
  (jaringan Compose), atau `host.docker.internal`. Host lain langsung ditolak oleh `k6/lib/config.js`.
- Memakai **project Compose terpisah** `capstone-loadtest`, dengan volume DB sendiri dan port
  `127.0.0.1:3300` (backend) serta `127.0.0.1:55432` (DB). DB development tidak tersentuh.
- `compose.loadtest.yml` memakai tag `!override` untuk mengganti port, dan tag ini butuh
  **Docker Compose 2.24 ke atas** (cek dengan `docker compose version`). Versi lama menggabungkan
  daftar port, sehingga port development ikut terbuka atau bentrok.
- Tidak ada `POST /api/recommendations/runs`, `POST .../selections`, maupun `/api/ingest/*` di skenario
  beban. Pengecualiannya `setup()`, yang membuat satu run per user UKO **sekali saja** dan hanya kalau
  `GET /current` menjawab 404. POST runs memakai rule engine backend (tanpa ML atau LLM). Waktu
  `setup()` dilaporkan terpisah (`setup_duration_ms`) dan request-nya diberi tag `phase:setup`,
  sehingga tidak masuk angka beban.

## Data

Dashboard membaca `ml/data` langsung (dataset sintetis penuh: 128 UKO × 669 hari, 2025-01-01 sampai
2026-10-31). Isi DB hanya user, run, dan pilihan rekomendasi dari seed, jadi tidak perlu memuat data
tambahan. Request detail UKO pertama membaca semua CSV ke cache (sekitar 3–4 detik). `setup()`
memanaskan cache ini lebih dulu.

## Langkah (PowerShell, dari root repo)

```powershell
# 1. Spesifikasi mesin (catat di laporan)
Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores, NumberOfLogicalProcessors
[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
docker info --format '{{.NCPU}} CPU, {{.MemTotal}} bytes untuk Docker'

# 2. Nyalakan stack load-test (migrasi + seed ikut jalan)
docker compose -p capstone-loadtest -f docker-compose.yml -f loadtest/compose.loadtest.yml up -d --build db migrate backend
docker compose -p capstone-loadtest ps

# 3. Smoke: validasi skrip (1 VU, 30 detik)
.\loadtest\scripts\run-k6.ps1 -Scenario smoke -Mix realistic

# 4. Load: 12 -> 25 -> 50 VU, tiap tahap 2 menit, diulang 3 kali untuk tiap campuran peran
.\loadtest\scripts\run-k6.ps1 -Scenario load -Mix realistic -Repeat 3
.\loadtest\scripts\run-k6.ps1 -Scenario load -Mix aggregation -Repeat 3

# 5. Stress: 50 -> 100 -> 150 -> 200 -> 300 VU, sampai titik jenuh terlihat
.\loadtest\scripts\run-k6.ps1 -Scenario stress -Mix realistic -Repeat 3

# 6. Soak (opsional): 25 VU selama 15 menit
.\loadtest\scripts\run-k6.ps1 -Scenario soak -Mix realistic

# 7. Ringkas 3 run terakhir: median p50/p95/p99, error rate, RPS, serta CPU dan memori container
.\loadtest\scripts\summarize.ps1 -Scenario load -Mix realistic
.\loadtest\scripts\summarize.ps1 -Scenario load -Mix aggregation
.\loadtest\scripts\summarize.ps1 -Scenario stress -Mix realistic

# 8. Matikan dan hapus stack load-test beserta volumenya (hanya project capstone-loadtest)
docker compose -p capstone-loadtest -f docker-compose.yml -f loadtest/compose.loadtest.yml down -v
```

Tahapan bisa diatur lewat `-K6Env`, misalnya
`-K6Env 'STEPS=12,25,50','HOLD=1m'` (load atau stress) atau `-K6Env 'VUS=25','DURATION=10m'` (soak).

## Skenario dan campuran peran

| Skrip | Bentuk |
|---|---|
| `smoke.js` | 1 VU, 30 detik. Setiap iterasi menjalankan alur health, UKO, Area, dan Regional. |
| `load.js` | `STEPS=12,25,50`, `RAMP=30s`, `HOLD=2m` |
| `stress.js` | `STEPS=50,100,150,200,300`, `RAMP=30s`, `HOLD=1m` |
| `soak.js` | `VUS=25`, `DURATION=15m` |

Setiap peran berjalan sebagai **scenario k6 sendiri**, dengan jumlah VU sebanding dengan campuran,
ditambah 1 VU `/api/health` sebagai pembanding. VU dibagi dengan metode sisa terbesar, dan jumlah
per peran selalu sama dengan total. Selama total minimal 3, setiap peran mendapat minimal 1 VU.
Di bawah 3, VU diberikan ke porsi terbesar dan peran lain tidak dijalankan (contoh `realistic`:
2 VU menjadi 1/1/0, 1 VU menjadi 1/0/0).

| `MIX` | UKO | Area | Regional | Contoh 12 VU |
|---|---|---|---|---|
| `realistic` | 60% | 30% | 10% | 7 / 4 / 1 |
| `aggregation` | 30% | 50% | 20% | 4 / 6 / 2 |

Alur mengikuti panggilan frontend (jeda berpikir 1–3 detik, deterministik per VU dan iterasi).
Drill-down mengirim 3 request `GET /api/uko/:code?period=7d|mtd|ytd` sekaligus, sama seperti
`frontend/src/services/ukoService.js`.
- **Area Head:** `me` → `areas/:code` (Grid View, endpoint agregasi) → drill-down satu unit →
  `selections` → `selections/stats`
- **UKO:** `me` → drill-down UKO sendiri → `recommendations/current`
- **Regional:** `me` → `uko` → `areas` → `areas/:code` (baca saja; frontend belum punya halaman Regional)

Kedua campuran memakai alur yang sama. `aggregation` hanya memperbesar porsi Area dan Regional,
jadi endpoint agregasi `GET /api/areas/:code` lebih sering dipanggil.

ID user seed per peran bisa diganti lewat `-K6Env 'UKO_IDS=4,5,6,7,8','AREA_IDS=2,3','REGIONAL_IDS=1'`.
Nilai default-nya mengikuti urutan seed pada DB yang baru (user 8 adalah Andi, UKO 1001).

Kalau sebuah response gagal atau body-nya bukan JSON, check `... is 2xx` atau `... has a JSON body`
gagal dan iterasi itu berhenti tanpa melempar exception, jadi error tetap terhitung di ringkasan.

## Hasil

`loadtest/results/` (di-ignore git) berisi file per run:
- `<skenario>-<mix>-<waktu>.txt`: p50, p95, p99, dan error rate per endpoint, total RPS, serta waktu setup.
- `<skenario>-<mix>-<waktu>.json`: ringkasan lengkap k6.
- `<skenario>-<mix>-runN-<waktu>-docker-stats.csv`: CPU dan memori container setiap 2 detik.

Belum ada ambang (threshold) yang bisa menggagalkan test. Isi `options.thresholds` di `k6/lib/summary.js`
hanya membuka sub-metrik fase beban (`max>=0`, selalu lolos). Ambang sungguhan ditetapkan setelah
baseline dari 3 kali pengulangan.
