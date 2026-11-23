# Validasi dataset sintetis

Sumber: `ml/data` · periode 2025-01-01 s.d. 2026-10-31 · seed 42

Dibuat otomatis oleh `python ml/scripts/validate_datasets.py`; jangan diedit manual.

## Ringkasan: 28/28 cek lolos

| Cek | Hasil | Detail |
| --- | --- | --- |
| Format long key-only: satu baris per seri x tanggal (TANGGAL, NILAI), metadata di profil | ✅ | 35 tabel harian |
| Hierarki: 2 region x 4 area, setiap area punya KC, KCP, Unit, KK | ✅ | 2 region, area/region=[4, 4], 128 UKO + 2 Regional Office |
| Identitas DPK (IWS = korporasi + retail, CASA = giro + tabungan, ...) | ✅ | selisih maks 0 |
| Total kredit = Mikro + Small + Konsumer + Medium | ✅ | selisih maks 0 |
| Kol-2 + NPL tidak melebihi OS | ✅ | 0 sel melanggar |
| Segmen sesuai tipe kantor (Medium hanya RO, KK tanpa kredit, Unit tanpa Small) | ✅ | medium di luar RO=0, kredit KK=0, small di Unit=0 |
| Kredit tidak bergerak di weekend / libur nasional | ✅ | perubahan maks 0 |
| Hari libur: tabungan & giro retail tetap bergerak (ATM/mobile) tapi lebih tenang dari hari kerja | ✅ | volatilitas libur/hari kerja tabungan=0.56, volatilitas libur/hari kerja giro_retail=0.40 |
| Hari libur: giro korporasi diam (RTGS/SKN tutup), hanya berubah saat bunga dikreditkan | ✅ | perubahan maks di hari libur selain akhir bulan 0 |
| Tabungan terus tertarik selama libur & cuti bersama Lebaran 2026 (18-24 Mar) | ✅ | 100% UKO saldo tabungannya turun selama libur |
| Komponen laba-rugi akumulatif & reset ke 0 tiap 1 Januari | ✅ | 7/7 file |
| UKO baru bernilai 0 sebelum tanggal buka | ✅ | 4 UKO dibuka di tengah periode |
| Rasio yang tidak berlaku = NaN (COC Kantor Kas, COF Regional Office, sebelum kantor dibuka), tidak ada 0 | ✅ | COC Kantor Kas: NaN, COF Regional Office: NaN, semua rasio sebelum kantor dibuka: NaN; nilai 0: 0 |
| Rasio awal tahun wajar: median 10 hari pertama Januari dalam 10% dari median Februari | ✅ | lihat tabel rasio awal tahun |
| Semua rasio harian dalam batas wajar (termasuk skenario stres) | ✅ | COF (%) 1.5%..4.2%, COC (%) -2.8%..16.4%, CIR (%) 25.2%..122.8%, BOPO (%) 26.0%..192.3% |
| Fat tail: excess kurtosis return harian > 0 untuk semua produk | ✅ | min 1.97 |
| Volatility clustering tiap produk (termasuk korporasi): median ACF abs(return) >= 0.05 dan >= 80% seri signifikan uji Ljung-Box (5%) | ✅ | ACF min 0.088, seri signifikan min 96% |
| Lognormal: saldo menceng kanan, log-saldo jauh lebih simetris | ✅ | lihat tabel distribusi |
| Korelasi: satu UKO > satu KC > satu area > satu region > antar region | ✅ | 0.394 > 0.284 > 0.217 > 0.161 > 0.130 |
| Suku bunga: bunga deposito mengikuti BI-Rate (lag 60 hari) & porsi deposito naik setelah kenaikan BI-Rate | ✅ | korelasi=0.96, porsi deposito 34.0% -> 36.6% |
| Acuan resmi - NPL gross UKO sehat dalam 1.5%-3.5% | ✅ | median 2.37% |
| Acuan resmi - Kol-2 (special mention) UKO sehat dalam 3.0%-6.5% | ✅ | median 4.49% |
| Acuan resmi - BOPO UKO sehat dalam 65.0%-85.0% | ✅ | median 74.92% |
| Acuan resmi - Cost of fund UKO sehat dalam 2.0%-3.5% | ✅ | median 2.07% |
| Acuan resmi - Cost of credit UKO sehat dalam 2.0%-3.5% | ✅ | median 3.08% |
| Acuan resmi - Cost to income ratio UKO sehat dalam 35.0%-55.0% | ✅ | median 48.02% |
| UKO kredit memburuk: NPL gross naik melewati 5% (ambang stres internal dataset, > 2x median UKO sehat; bukan ambang regulasi) | ✅ | median NPL gross akhir 6.04% vs sehat 2.37% |
| Skenario terpisah jelas (bahan clustering) | ✅ | lihat tabel skenario |

## Rasio UKO sehat vs acuan resmi

Median UKO berskenario `sehat` pada posisi akhir data, dibandingkan dengan angka BRI FY2025 (konsolidasi) dan kerangka regulasi yang berlaku (POJK 4/2016 & SEOJK 14/2017; POJK 15/2017 sudah dicabut oleh POJK 5/2024). COF UKO wajar sedikit di bawah angka BRI karena BRI juga menanggung pendanaan wholesale yang lebih mahal. Rasio kredit hanya dihitung untuk UKO yang punya kredit.

| Rasio | Median UKO sehat | Rentang sehat dipakai | Acuan | Sumber | Sesuai |
| --- | --- | --- | --- | --- | --- |
| NPL gross | 2.37% | 1.5% - 3.5% | Penilaian kesehatan kini berbasis risiko tanpa batas angka (POJK 4/2016, SEOJK 14/2017); BRI FY2025 3,07-3,29%; industri Des 2025 2,05% | POJK No. 4/POJK.03/2016; SEOJK No. 14/SEOJK.03/2017; BRI Annual Report 2025; OJK (Des 2025) | ✅ |
| Kol-2 (special mention) | 4.49% | 3.0% - 6.5% | Tidak ada batas regulasi; BRI SML 1H25 5,15%, loan at risk 10-11% | BRI 1H25 results; panduan manajemen BRI 2025 | ✅ |
| BOPO | 74.92% | 65.0% - 85.0% | > 100% = beban melebihi pendapatan. Acuan pasar (matriks lama SE BI 6/23/DPNP, sudah dicabut): <= 94% peringkat 1. BRI FY2025 71,50% | BRI Annual Report 2025; POJK No. 4/POJK.03/2016 (BOPO sebagai parameter rentabilitas) | ✅ |
| Cost of fund | 2.07% | 2.0% - 3.5% | Tidak ada batas regulasi; BRI FY2025 2,87% | BRI Annual Report 2025 | ✅ |
| Cost of credit | 3.08% | 2.0% - 3.5% | Tidak ada batas regulasi; BRI 9M25 3,3%, panduan 2026 2,9-3,2% | BRI 9M25 results; BRI Q4 2025 earnings call | ✅ |
| Cost to income ratio | 48.02% | 35.0% - 55.0% | Tidak ada batas regulasi; BRI FY2025 38,92% (definisi BRI: opex / total pendapatan operasional). Definisi proyek (opex / NII, arahan mentor) memberi angka sedikit lebih tinggi | BRI Annual Report 2025 | ✅ |

## Rasio di awal tahun & rentang wajar

Semua beban diakru harian (opex per hari kalender, biaya sekali-jalan diamortisasi 90 hari, CKPN dihitung ulang tiap akhir bulan lalu dibentuk merata pada bulan berikutnya), sehingga rasio YTD sudah stabil sejak awal Januari. Rasio yang tidak berlaku ditulis `NaN` dan tidak ikut dihitung di statistik. Batas wajar mencakup skenario stres (mis. BOPO > 100% pada `kredit_memburuk`, COC negatif saat CKPN di-release pada `pemulihan`).

| Rasio | Tahun | Median 1-10 Jan | Median Feb | Min-maks Januari | Min-maks seluruh data | Batas wajar |
| --- | --- | --- | --- | --- | --- | --- |
| COF (%) | 2025 | 2.77% | 2.73% | 2.0% s.d. 4.2% | 1.5% s.d. 4.2% | 0% s.d. 6% |
| COF (%) | 2026 | 2.07% | 2.04% | 1.5% s.d. 3.4% | 1.5% s.d. 4.2% | 0% s.d. 6% |
| COC (%) | 2025 | 2.57% | 2.61% | 1.5% s.d. 8.5% | -2.8% s.d. 16.4% | -5% s.d. 17% |
| COC (%) | 2026 | 3.68% | 3.51% | -2.3% s.d. 13.0% | -2.8% s.d. 16.4% | -5% s.d. 17% |
| CIR (%) | 2025 | 46.61% | 47.82% | 30.3% s.d. 85.0% | 25.2% s.d. 122.8% | 0% s.d. 150% |
| CIR (%) | 2026 | 53.69% | 53.51% | 25.2% s.d. 122.8% | 25.2% s.d. 122.8% | 0% s.d. 150% |
| BOPO (%) | 2025 | 75.40% | 76.77% | 57.6% s.d. 144.5% | 26.0% s.d. 192.3% | 25% s.d. 200% |
| BOPO (%) | 2026 | 83.43% | 81.93% | 26.0% s.d. 190.3% | 26.0% s.d. 192.3% | 25% s.d. 200% |

## Distribusi, fat tail & volatility clustering

Return harian = perubahan log saldo pada hari kerja. Excess kurtosis > 0 berarti ekor lebih tebal dari distribusi normal. Volatility clustering diuji dengan autokorelasi abs(return) dan uji Ljung-Box Q(10) per seri (kritis 18,31 pada 5%); jump ikut memicu periode volatil sehingga clustering dana korporasi tidak tertutup oleh jump. Saldo antar UKO menceng kanan sedangkan log-saldonya hampir simetris, ciri distribusi lognormal.

| Produk | Excess kurtosis return harian (median) | ACF(1) return^2 (median) | ACF abs(return) lag 1-10 (median) | Seri signifikan Ljung-Box Q(10) abs(return) | ACF(1) return (median) | Skew saldo | Skew log-saldo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| tabungan | 1.97 | 0.146 | 0.088 | 96% | 0.168 | 3.21 | 0.21 |
| giro_retail | 10.45 | 0.076 | 0.132 | 97% | 0.061 | 3.42 | 0.05 |
| giro_corp | 6.3 | 0.067 | 0.15 | 98% | 0.006 | 3.14 | -0.24 |
| depo_retail | 6.87 | 0.096 | 0.143 | 97% | 0.033 | 2.92 | -0.01 |
| depo_corp | 7.54 | 0.065 | 0.166 | 99% | -0.007 | 2.48 | -0.28 |

## Korelasi perubahan harian per tingkat hierarki

Rata-rata korelasi antar pasangan seri. Baris pertama membandingkan produk berbeda dalam satu UKO; baris lainnya membandingkan produk yang sama di UKO yang makin jauh hierarkinya.

| Tingkat | Rata-rata korelasi perubahan harian | Jumlah pasangan |
| --- | --- | --- |
| Antar produk dalam satu UKO | 0.394 | 1030 |
| Satu KC (UKO berbeda) | 0.284 | 1720 |
| Satu area (KC berbeda) | 0.217 | 1992 |
| Satu region (area berbeda) | 0.161 | 11958 |
| Antar region | 0.13 | 15950 |

## Skenario suku bunga, porsi deposito & COF (akhir bulan)

Bunga produk mengikuti BI-Rate dengan jeda. Saat bunga naik, dana bergeser dari CASA ke deposito sehingga COF naik; COF adalah rasio YTD sehingga kembali dihitung dari awal setiap Januari.

| Bulan | BI-Rate | Bunga deposito retail | Porsi deposito di DPK | COF median UKO (YTD) |
| --- | --- | --- | --- | --- |
| 2025-01 | 0.0575 | 0.0495 | 0.4048 | 0.0274 |
| 2025-02 | 0.0575 | 0.049 | 0.4033 | 0.0273 |
| 2025-03 | 0.0575 | 0.0485 | 0.4053 | 0.0272 |
| 2025-04 | 0.0575 | 0.0483 | 0.3956 | 0.0271 |
| 2025-05 | 0.055 | 0.0478 | 0.3913 | 0.027 |
| 2025-06 | 0.055 | 0.0471 | 0.3892 | 0.0267 |
| 2025-07 | 0.0525 | 0.0461 | 0.3866 | 0.0265 |
| 2025-08 | 0.05 | 0.0448 | 0.3802 | 0.0263 |
| 2025-09 | 0.0475 | 0.0432 | 0.3807 | 0.026 |
| 2025-10 | 0.0475 | 0.0418 | 0.3666 | 0.0256 |
| 2025-11 | 0.0475 | 0.0409 | 0.359 | 0.0253 |
| 2025-12 | 0.0475 | 0.0403 | 0.3532 | 0.0249 |
| 2026-01 | 0.0475 | 0.04 | 0.3458 | 0.0206 |
| 2026-02 | 0.0475 | 0.0398 | 0.3433 | 0.0203 |
| 2026-03 | 0.0475 | 0.0396 | 0.3492 | 0.0202 |
| 2026-04 | 0.0475 | 0.0395 | 0.337 | 0.0202 |
| 2026-05 | 0.0525 | 0.0401 | 0.3392 | 0.0202 |
| 2026-06 | 0.0575 | 0.0424 | 0.3394 | 0.0205 |
| 2026-07 | 0.0575 | 0.0445 | 0.3455 | 0.0208 |
| 2026-08 | 0.0575 | 0.0458 | 0.3473 | 0.0213 |
| 2026-09 | 0.0575 | 0.0465 | 0.3572 | 0.0215 |
| 2026-10 | 0.0575 | 0.0471 | 0.3657 | 0.0218 |

## Profil per skenario (median, posisi akhir data)

Skenario adalah ground truth (`meta/uko_profile.csv`) untuk mengevaluasi hasil clustering.

| SKENARIO | Jumlah UKO | BOPO (%) | CIR (%) | COC (%) | COF (%) | NPL | KOL2 | Pertumbuhan DPK 10 bln terakhir |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 13 | 0.7852 | 0.5301 | 0.0294 | 0.0313 | 0.0221 | 0.0437 | 0.0753 |
| dpk_menurun | 19 | 0.7852 | 0.5094 | 0.0311 | 0.0223 | 0.0261 | 0.0492 | -0.0995 |
| korporat_volatil | 5 | 0.8374 | 0.4542 | 0.0332 | 0.0216 | 0.0287 | 0.0506 | 0.0369 |
| kredit_memburuk | 11 | 1.1549 | 0.5426 | 0.0793 | 0.0236 | 0.0604 | 0.0892 | 0.0958 |
| pemulihan | 16 | 0.8071 | 0.5468 | 0.0309 | 0.0213 | 0.0344 | 0.0522 | 0.0224 |
| sehat | 43 | 0.7492 | 0.4802 | 0.0308 | 0.0207 | 0.0237 | 0.0449 | 0.0411 |
| tidak_efisien | 14 | 0.899 | 0.8315 | 0.0325 | 0.0204 | 0.0296 | 0.0406 | 0.0615 |
| tumbuh_agresif | 9 | 0.8097 | 0.3682 | 0.0506 | 0.0202 | 0.0343 | 0.0605 | 0.1113 |
