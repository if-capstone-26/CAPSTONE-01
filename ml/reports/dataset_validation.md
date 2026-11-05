# Validasi dataset sintetis

Sumber: `ml/data` · periode 2025-01-01 s.d. 2026-10-31 · seed 42

Dibuat otomatis oleh `python ml/scripts/validate_datasets.py`; jangan diedit manual.

## Ringkasan: 24/24 cek lolos

| Cek | Hasil | Detail |
| --- | --- | --- |
| Hierarki: 2 region x 4 area, setiap area punya KC, KCP, Unit, KK | ✅ | 2 region, area/region=[4, 4], 128 UKO + 2 Regional Office |
| Identitas DPK (IWS = korporasi + retail, CASA = giro + tabungan, ...) | ✅ | selisih maks 0 |
| Total kredit = Mikro + Small + Konsumer + Medium | ✅ | selisih maks 0 |
| Kol-2 + NPL tidak melebihi OS | ✅ | 0 sel melanggar |
| Segmen sesuai tipe kantor (Medium hanya RO, KK tanpa kredit, Unit tanpa Small) | ✅ | medium di luar RO=0, kredit KK=0, small di Unit=0 |
| Kredit tidak bergerak di weekend / libur nasional | ✅ | perubahan maks 0 |
| Hari libur: tabungan & giro retail tetap bergerak (ATM/mobile) tapi lebih tenang dari hari kerja | ✅ | volatilitas libur/hari kerja tabungan=0.55, volatilitas libur/hari kerja giro_retail=0.38 |
| Hari libur: giro korporasi diam (RTGS/SKN tutup), hanya berubah saat bunga dikreditkan | ✅ | perubahan maks di hari libur selain akhir bulan 0 |
| Tabungan terus tertarik selama libur & cuti bersama Lebaran 2026 (18-24 Mar) | ✅ | 100% UKO saldo tabungannya turun selama libur |
| Komponen laba-rugi akumulatif & reset ke 0 tiap 1 Januari | ✅ | 7/7 file |
| UKO baru bernilai 0 sebelum tanggal buka | ✅ | 4 UKO dibuka di tengah periode |
| Fat tail: excess kurtosis return harian > 0 untuk semua produk | ✅ | min 2.07 |
| Volatility clustering: autokorelasi abs(return) positif | ✅ | min 0.016 |
| Lognormal: saldo menceng kanan, log-saldo jauh lebih simetris | ✅ | lihat tabel distribusi |
| Korelasi: satu UKO > satu KC > satu area > satu region > antar region | ✅ | 0.323 > 0.274 > 0.213 > 0.167 > 0.141 |
| Suku bunga: bunga deposito mengikuti BI-Rate (lag 60 hari) & porsi deposito naik setelah kenaikan BI-Rate | ✅ | korelasi=0.96, porsi deposito 34.6% -> 36.9% |
| Acuan resmi - NPL gross UKO sehat dalam 1.5%-3.5% | ✅ | median 2.23% |
| Acuan resmi - Kol-2 (special mention) UKO sehat dalam 3.0%-6.5% | ✅ | median 4.48% |
| Acuan resmi - BOPO UKO sehat dalam 65.0%-85.0% | ✅ | median 73.19% |
| Acuan resmi - Cost of fund UKO sehat dalam 2.0%-3.5% | ✅ | median 2.10% |
| Acuan resmi - Cost of credit UKO sehat dalam 2.0%-3.5% | ✅ | median 2.93% |
| Acuan resmi - Cost to income ratio UKO sehat dalam 35.0%-55.0% | ✅ | median 47.54% |
| UKO kredit memburuk melewati batas NPL 5% (POJK 15/2017, pengawasan intensif) | ✅ | median NPL akhir 6.28% |
| Skenario terpisah jelas (bahan clustering) | ✅ | lihat tabel skenario |

## Rasio UKO sehat vs acuan resmi

Median UKO berskenario `sehat` pada posisi akhir data, dibandingkan dengan batas regulasi BI/OJK dan angka BRI FY2025 (konsolidasi). COF UKO wajar sedikit di bawah angka BRI karena BRI juga menanggung pendanaan wholesale yang lebih mahal. Rasio kredit hanya dihitung untuk UKO yang punya kredit.

| Rasio | Median UKO sehat | Rentang sehat dipakai | Acuan | Sumber | Sesuai |
| --- | --- | --- | --- | --- | --- |
| NPL gross | 2.23% | 1.5% - 3.5% | SE BI 6/23/DPNP: <= 2% peringkat 1, 2-3% peringkat 2; POJK 15/2017: NPL neto > 5% = pengawasan intensif. BRI FY2025 3,07-3,29%; industri Des 2025 2,05% | SE BI No. 6/23/DPNP (2004); POJK No. 15/POJK.03/2017; BRI Annual Report 2025; OJK (Des 2025) | ✅ |
| Kol-2 (special mention) | 4.48% | 3.0% - 6.5% | Tidak ada batas regulasi; BRI SML 1H25 5,15%, loan at risk 10-11% | BRI 1H25 results; panduan manajemen BRI 2025 | ✅ |
| BOPO | 73.19% | 65.0% - 85.0% | SE BI 6/23/DPNP: <= 94% peringkat 1, > 97% peringkat 5; > 100% beban melebihi pendapatan. BRI FY2025 71,50% | SE BI No. 6/23/DPNP (2004); BRI Annual Report 2025 | ✅ |
| Cost of fund | 2.10% | 2.0% - 3.5% | Tidak ada batas regulasi; BRI FY2025 2,87% | BRI Annual Report 2025 | ✅ |
| Cost of credit | 2.93% | 2.0% - 3.5% | Tidak ada batas regulasi; BRI 9M25 3,3%, panduan 2026 2,9-3,2% | BRI 9M25 results; BRI Q4 2025 earnings call | ✅ |
| Cost to income ratio | 47.54% | 35.0% - 55.0% | Tidak ada batas regulasi; BRI FY2025 38,92% (definisi BRI: opex / total pendapatan operasional). Definisi proyek (opex / NII, arahan mentor) memberi angka sedikit lebih tinggi | BRI Annual Report 2025 | ✅ |

## Distribusi, fat tail & volatility clustering

Return harian = perubahan log saldo pada hari kerja. Excess kurtosis > 0 berarti ekor lebih tebal dari distribusi normal; autokorelasi abs(return) > 0 berarti volatilitas mengelompok (GARCH). Saldo antar UKO menceng kanan sedangkan log-saldonya hampir simetris, ciri distribusi lognormal.

| Produk | Excess kurtosis return harian (median) | ACF(1) return^2 (median) | ACF abs(return) lag 1-10 (median) | ACF(1) return (median) | Skew saldo | Skew log-saldo |
| --- | --- | --- | --- | --- | --- | --- |
| tabungan | 2.07 | 0.125 | 0.078 | 0.17 | 3.17 | 0.21 |
| giro_retail | 13.84 | 0.018 | 0.06 | 0.065 | 3.33 | 0.03 |
| giro_corp | 24.22 | -0.002 | 0.023 | 0.017 | 2.62 | -0.31 |
| depo_retail | 11.46 | 0.034 | 0.083 | 0.032 | 2.89 | 0.0 |
| depo_corp | 35.56 | -0.009 | 0.016 | -0.001 | 2.54 | -0.32 |

## Korelasi perubahan harian per tingkat hierarki

Rata-rata korelasi antar pasangan seri. Baris pertama membandingkan produk berbeda dalam satu UKO; baris lainnya membandingkan produk yang sama di UKO yang makin jauh hierarkinya.

| Tingkat | Rata-rata korelasi perubahan harian | Jumlah pasangan |
| --- | --- | --- |
| Antar produk dalam satu UKO | 0.323 | 1030 |
| Satu KC (UKO berbeda) | 0.274 | 1720 |
| Satu area (KC berbeda) | 0.213 | 1992 |
| Satu region (area berbeda) | 0.167 | 11958 |
| Antar region | 0.141 | 15950 |

## Skenario suku bunga, porsi deposito & COF (akhir bulan)

Bunga produk mengikuti BI-Rate dengan jeda. Saat bunga naik, dana bergeser dari CASA ke deposito sehingga COF naik; COF adalah rasio YTD sehingga kembali dihitung dari awal setiap Januari.

| Bulan | BI-Rate | Bunga deposito retail | Porsi deposito di DPK | COF median UKO (YTD) |
| --- | --- | --- | --- | --- |
| 2025-01 | 0.0575 | 0.0495 | 0.4075 | 0.0273 |
| 2025-02 | 0.0575 | 0.049 | 0.4073 | 0.0272 |
| 2025-03 | 0.0575 | 0.0485 | 0.4071 | 0.027 |
| 2025-04 | 0.0575 | 0.0483 | 0.3999 | 0.027 |
| 2025-05 | 0.055 | 0.0478 | 0.3962 | 0.0269 |
| 2025-06 | 0.055 | 0.0471 | 0.3941 | 0.0267 |
| 2025-07 | 0.0525 | 0.0461 | 0.3882 | 0.0265 |
| 2025-08 | 0.05 | 0.0448 | 0.3825 | 0.0263 |
| 2025-09 | 0.0475 | 0.0432 | 0.3815 | 0.0261 |
| 2025-10 | 0.0475 | 0.0418 | 0.3716 | 0.0258 |
| 2025-11 | 0.0475 | 0.0409 | 0.366 | 0.0254 |
| 2025-12 | 0.0475 | 0.0403 | 0.3611 | 0.0251 |
| 2026-01 | 0.0475 | 0.04 | 0.353 | 0.0209 |
| 2026-02 | 0.0475 | 0.0398 | 0.349 | 0.0209 |
| 2026-03 | 0.0475 | 0.0396 | 0.3536 | 0.0208 |
| 2026-04 | 0.0475 | 0.0395 | 0.3437 | 0.0208 |
| 2026-05 | 0.0525 | 0.0401 | 0.3458 | 0.0208 |
| 2026-06 | 0.0575 | 0.0424 | 0.3466 | 0.021 |
| 2026-07 | 0.0575 | 0.0445 | 0.3503 | 0.0212 |
| 2026-08 | 0.0575 | 0.0458 | 0.353 | 0.0216 |
| 2026-09 | 0.0575 | 0.0465 | 0.3624 | 0.0219 |
| 2026-10 | 0.0575 | 0.0471 | 0.3685 | 0.0221 |

## Profil per skenario (median, posisi akhir data)

Skenario adalah ground truth (`meta/uko_profile.csv`) untuk mengevaluasi hasil clustering.

| SKENARIO | Jumlah UKO | BOPO (%) | CIR (%) | COC (%) | COF (%) | NPL | KOL2 | Pertumbuhan DPK 10 bln terakhir |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 13 | 0.7876 | 0.5206 | 0.0291 | 0.0311 | 0.0235 | 0.0403 | 0.0674 |
| dpk_menurun | 19 | 0.778 | 0.497 | 0.0326 | 0.0224 | 0.0266 | 0.0518 | -0.1223 |
| korporat_volatil | 5 | 0.8113 | 0.4427 | 0.0323 | 0.0226 | 0.0269 | 0.0459 | 0.039 |
| kredit_memburuk | 11 | 1.0486 | 0.5412 | 0.0742 | 0.0234 | 0.0628 | 0.0991 | 0.0818 |
| pemulihan | 16 | 0.84 | 0.5405 | 0.036 | 0.0215 | 0.0365 | 0.0542 | 0.0304 |
| sehat | 43 | 0.7319 | 0.4754 | 0.0293 | 0.021 | 0.0223 | 0.0448 | 0.0488 |
| tidak_efisien | 14 | 0.8891 | 0.8239 | 0.0336 | 0.0201 | 0.0297 | 0.0411 | 0.0543 |
| tumbuh_agresif | 9 | 0.8512 | 0.3753 | 0.0504 | 0.0204 | 0.033 | 0.0609 | 0.1196 |
