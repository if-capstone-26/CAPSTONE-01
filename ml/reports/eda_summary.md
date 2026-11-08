# Ringkasan EDA — Dataset Kinerja UKO

Analisis lengkap ada di [`ml/notebooks/eda.ipynb`](../notebooks/eda.ipynb). Halaman ini merangkum temuan utama dan
grafiknya. Semua angka berasal dari dataset `ml/data/` (seed 42, 1 Jan 2025 – 31 Okt 2026).

## 1. Gambaran umum

- **36 file CSV**: 11 DPK, 15 kredit, 7 komponen laba-rugi (YTD), 1 rasio, 1 suku bunga, 1 profil.
- **130 kantor** (128 UKO + 2 Regional Office) × **669 hari** (435 hari kerja), dengan hierarki 2 region → 8 area →
  16 KC.
- Setiap UKO punya **skenario** (`sehat` 33%, sisanya 7 skenario khusus), dan tiap area berisi ≥ 4 skenario.

![Komposisi kantor](eda/figures/01_komposisi_kantor.png)

## 2. Kualitas data

- Semua identitas akuntansi terpenuhi (**0 pelanggaran**), tidak ada saldo negatif, `Kode uker` unik, dan tidak ada
  rasio bernilai 0.
- `NaN` hanya muncul di tempat yang memang tidak berlaku: COC Kantor Kas, COF Regional Office, dan hari sebelum
  4 kantor baru dibuka.

![Missing value](eda/figures/02_missing_value.png)

## 3. DPK

- Total ≈ **Rp31,6 T**. Tabungan ≈ 45% dan porsinya naik; deposito korporasi turun (11,7% → 9,1%) seiring
  penurunan BI-Rate.
- Ukuran kantor sangat timpang: median DPK KC ≈ Rp994 M vs KK ≈ Rp27 M (**~37×**).
- `dpk_menurun` satu-satunya skenario dengan median pertumbuhan negatif (≈ −14%); `tumbuh_agresif` tertinggi
  (≈ +24%).

![Komposisi DPK](eda/figures/03_komposisi_dpk.png)
![CASA & pertumbuhan](eda/figures/03_casa_pertumbuhan.png)

## 4. Kredit & kualitas kredit

- OS naik ≈ 17% (Rp27,2 T → Rp31,7 T). NPL tertinggi di Small (3,6%) dan Mikro (3,3%).
- `kredit_memburuk` berakhir dengan NPL ≈ 6% (di atas level stres internal 5%), sedangkan `pemulihan` turun dari ≈ 7%.
- **Kol-2 mendahului NPL ±53 hari** (median), sehingga Kol-2 adalah *leading indicator* yang berguna untuk EWS.

![Kualitas kredit](eda/figures/04_kualitas_kredit_skenario.png)
![Lag Kol-2 ke NPL](eda/figures/04_lag_kol2_npl.png)

## 5. Keuangan & rasio

- Median `sehat`: COF 2,1%, COC 3,1%, CIR 48%, BOPO 75%, semuanya di dalam rentang sehat.
- Skenario khusus menyimpang di rasio yang sesuai: `dana_mahal` di COF, `kredit_memburuk` di COC (8%) dan BOPO
  (118%), `tidak_efisien` di CIR (83%).
- Korelasi kuat:
  - NPL ↔ COC (ρ ≈ 0,76)
  - CASA ↔ COF (ρ ≈ −0,93)
  - Pertumbuhan kredit ↔ CIR (ρ ≈ −0,62)
- Rasio YTD melompat di 1 Januari karena reset, bukan karena lonjakan biaya.

![Rasio per skenario](eda/figures/05_rasio_skenario.png)
![Korelasi rasio](eda/figures/05_korelasi_rasio.png)

## 6. Suku bunga

- BI-Rate turun 6,00% → 4,75% (2025) lalu naik ke 5,75% (2026). Suku bunga produk menyusul dengan jeda.
- Porsi deposito (≈ 41% → 34%) dan cost of fund ikut turun, lalu naik lagi setelah BI-Rate naik.

![Transmisi suku bunga](eda/figures/06_transmisi_bunga.png)

## 7. Pola waktu & musiman

- Ada siklus gajian: tabungan naik di tanggal 25–31 dan turun di tanggal 1–8.
- Lebaran: tabungan naik ±3 minggu sebelum Idulfitri (THR), lalu turun dari H-10 sampai H+3.
- Window dressing: giro korporasi naik ≈ +3% di hari tutup bulan dan ≈ +5,5% di tutup kuartal.
- Di hari libur, aktivitas retail ≈ 40–50% hari kerja, sedangkan dana korporasi, deposito, dan kredit tidak bergerak.

![Musiman](eda/figures/07_musiman_tanggal.png)
![Kalender tabungan](eda/figures/07_kalender_tabungan.png)

## 8. Karakteristik statistik

- Return harian **berekor tebal**: uji Jarque-Bera menolak normalitas di 88–100% seri.
- Return harian juga menunjukkan **volatility clustering**: Ljung-Box pada |return| signifikan di 92–99% seri.
- Dana korporasi jauh lebih volatil (std harian ≈ 7–9%) dibanding retail (≈ 0,5–1%).
- Log saldo **tidak stasioner** (ADF: hanya 10% kantor stasioner), sedangkan return 100% stasioner.

![Distribusi return](eda/figures/08_distribusi_return.png)
![Volatility clustering](eda/figures/08_volatility_clustering.png)

## 9. Korelasi hierarki

- Korelasi return tabungan antar kantor menurun mengikuti jarak hierarki: satu KC 0,46 > satu area 0,39 >
  satu region 0,33 > antar region 0,30.

![Korelasi hierarki](eda/figures/09_korelasi_hierarki.png)

## 10. Skenario

- Tiap skenario punya sidik jari multi-metrik yang jelas, sehingga cocok untuk evaluasi clustering/klasifikasi dan EWS.
- Waspadai **efek komposisi**: volatilitas DPK `kredit_memburuk` tinggi karena mayoritas UKO-nya KCP yang memiliki
  dana korporasi.

![Fingerprint skenario](eda/figures/10_fingerprint_skenario.png)
![Small multiples](eda/figures/10_small_multiples_skenario.png)

## 11. Outlier

- Pergerakan ekstrem hampir semuanya terjadi di dana korporasi. Yang terbesar adalah satu episode penempatan dana
  besar sementara di satu UNIT (Okt–Des 2025).
- Volatilitas dana korporasi tidak bergantung pada ukuran saldo (ρ ≈ 0).
- Outlier ini adalah sinyal, bukan error.

![Outlier](eda/figures/11_outlier_giro_korporasi.png)

## 12. Implikasi untuk modeling (rekomendasi, belum diimplementasikan)

| Kelompok | Kandidat fitur |
| -------- | -------------- |
| Transformasi | log saldo, return harian, pertumbuhan MoM/YoY |
| Kalender | tanggal dalam bulan, hari kerja/libur, jarak ke Lebaran, flag tutup bulan/kuartal/tahun |
| Lag & rolling | lag Kol-2 30–90 hari, rata-rata/volatilitas rolling 20–60 hari, rasio trailing 30 hari |
| Volatilitas | EWMA / GARCH variance, frekuensi hari dengan \|z\| > 2 |
| Suku bunga | BI-Rate, selisih bunga produk, perubahan BI-Rate dengan lag |
| Hierarki | rata-rata area/KC, deviasi kantor terhadap area |
| Struktur | tipe kantor, porsi CASA, porsi dana korporasi, log ukuran |

Catatan penting:

- Jangan mengisi `NaN` rasio dengan 0.
- Untuk agregasi KC/area/region, jumlahkan komponennya dulu baru hitung rasionya.
- Pakai split berdasarkan **waktu** dan **kelompok hierarki** agar tidak ada kebocoran antar kantor yang berkorelasi.
- Pilih metrik evaluasi yang robust terhadap outlier dana korporasi.
