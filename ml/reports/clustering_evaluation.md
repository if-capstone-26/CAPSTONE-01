# Evaluasi Anomaly Clustering UKO

Dibuat oleh `scripts/run_clustering.py` (model `anomaly-kmeans-v1`) untuk posisi **2026-10-30**: 128 UKO dikelompokkan ke **7 klaster** (silhouette 0,366). Regional Office tidak ikut karena bukan UKO.

## Metode

Hybrid **rules + K-Means**:

1. **Fitur.** Satu nilai per metrik per UKO, dihitung dari seri harian EWS (`scripts/ews/series.py`).
2. **Skor anomali (rules).** Robust z terhadap semua UKO: (nilai − median) / (MAD × 1,4826), hanya ke arah buruk, dipotong ke 0–6. Skor ≥ 1 = anomali (warning), ≥ 2 = critical, sama dengan level 1σ / 2σ rule `history` di EWS. Metrik yang tidak berlaku (Kantor Kas tanpa kredit, kantor yang buka < 1 tahun untuk fitur tahunan) diberi skor 0.
3. **Clustering.** K-Means pada vektor skor; k dipilih dari 4–10 dengan silhouette tertinggi. Klaster diurutkan dari yang paling ringan (0) ke yang paling berat.
4. **Label (rules).** Klaster dinamai dari maksimal 3 metrik dengan skor rata-rata ≥ 1 (mis. "CIR tinggi, BOPO tinggi"); tanpa metrik seperti itu namanya "Normal". Urgensi klaster = level skor rata-rata tertingginya.

Skenario di `meta/uko_profile.csv` hanya dipakai untuk evaluasi di bawah, tidak pernah menjadi input.

| Metrik | Fitur | Arah buruk | Berlaku untuk |
| --- | --- | --- | --- |
| CIR | rata-rata CIR trailing 30 hari selama 60 hari kerja terakhir | naik | semua UKO |
| CoC | rata-rata CoC trailing 30 hari selama 60 hari kerja terakhir | naik | UKO yang punya kredit |
| CoF | rata-rata CoF trailing 30 hari selama 60 hari kerja terakhir | naik | semua UKO |
| BOPO | rata-rata BOPO trailing 30 hari selama 60 hari kerja terakhir | naik | semua UKO |
| CKPN | perubahan log beban CKPN 120 hari kerja terakhir vs periode yang sama 250 hari kerja sebelumnya | naik | UKO yang punya kredit |
| DPK | pertumbuhan log saldo DPK year-over-year (rata-rata 20 hari kerja) | turun | semua UKO |
| Kredit | pertumbuhan log outstanding kredit year-over-year (rata-rata 20 hari kerja) | turun | UKO yang punya kredit |

## Pemilihan jumlah klaster

| k | Silhouette | Inertia | Dipilih |
| --- | --- | --- | --- |
| 4 | 0,344 | 280,8 |  |
| 5 | 0,347 | 237,6 |  |
| 6 | 0,356 | 205,2 |  |
| 7 | 0,366 | 179,3 | ✅ |
| 8 | 0,317 | 162,9 |  |
| 9 | 0,322 | 146,9 |  |
| 10 | 0,324 | 132,7 |  |

## Profil klaster

Skor rata-rata (robust z ke arah buruk) per metrik:

| Klaster | Label | Urgensi | Jumlah UKO | Skor CIR | Skor CoC | Skor CoF | Skor BOPO | Skor CKPN | Skor DPK | Skor Kredit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Normal | info | 61 | 0,17 | 0,28 | 0,10 | 0,23 | 0,25 | 0,19 | 0,18 |
| 1 | CoF tinggi | warning | 20 | 0,32 | 0,03 | 1,84 | 0,23 | 0,10 | 0,41 | 0,13 |
| 2 | DPK turun | critical | 18 | 0,25 | 0,19 | 0,35 | 0,24 | 0,11 | 2,25 | 0,37 |
| 3 | CKPN naik, CoC tinggi | critical | 4 | 0,01 | 2,15 | 0,00 | 0,58 | 2,61 | 0,23 | 0,00 |
| 4 | CIR tinggi | critical | 12 | 2,69 | 0,01 | 0,17 | 0,38 | 0,08 | 0,24 | 0,10 |
| 5 | CoC tinggi, BOPO tinggi, CKPN naik | critical | 8 | 0,85 | 3,72 | 0,50 | 3,56 | 1,30 | 0,13 | 1,10 |
| 6 | CIR tinggi, BOPO tinggi, Kredit turun | critical | 5 | 4,47 | 0,30 | 0,32 | 2,14 | 0,45 | 0,05 | 1,13 |

Median nilai metrik anggota klaster (rasio dalam %, DPK / Kredit / CKPN = perubahan log year-over-year):

| Klaster | Label | CIR | CoC | CoF | BOPO | CKPN | DPK | Kredit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Normal | 46,6% | 3,5% | 2,2% | 75,0% | 10,9% | 2,3% | 8,6% |
| 1 | CoF tinggi | 49,2% | 2,9% | 3,1% | 79,7% | 13,1% | 1,6% | 11,1% |
| 2 | DPK turun | 50,4% | 3,7% | 2,4% | 81,4% | 11,6% | -19,2% | 7,9% |
| 3 | CKPN naik, CoC tinggi | 41,7% | 6,7% | 2,1% | 90,6% | 109,2% | 5,6% | 18,3% |
| 4 | CIR tinggi | 74,8% | 3,2% | 2,1% | 84,3% | 28,8% | 3,0% | 9,2% |
| 5 | CoC tinggi, BOPO tinggi, CKPN naik | 56,8% | 8,2% | 2,6% | 131,0% | 61,1% | 2,7% | 1,6% |
| 6 | CIR tinggi, BOPO tinggi, Kredit turun | 90,0% | 2,9% | 2,5% | 112,1% | 38,1% | 4,3% | 0,1% |
| – | Median semua UKO | 50,3% | 3,6% | 2,4% | 81,4% | 16,3% | 1,0% | 8,0% |

Sebaran tipe kantor per klaster:

| Tipe kantor | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CABANG | 4 | 5 | 3 | 2 | 2 | 0 | 0 |
| KANTOR KAS | 16 | 6 | 1 | 0 | 9 | 0 | 0 |
| KCP | 14 | 5 | 5 | 0 | 0 | 5 | 3 |
| UNIT | 27 | 4 | 9 | 2 | 1 | 3 | 2 |

## Evaluasi terhadap skenario

Adjusted Rand index **0,339**, NMI **0,488**. Nilai ini wajar di bawah 1: skenario `pemulihan` sudah pulih di akhir data, `korporat_volatil` adalah volatilitas harian yang tidak diukur oleh fitur level, dan sebagian kantor berskenario mendapat parameter acak yang ringan. Ukuran yang lebih relevan adalah apakah anomali yang ditanam ikut muncul:

| Skenario | Jumlah UKO | Anomali yang diharapkan | Terdeteksi lewat klaster | Terdeteksi lewat skor UKO |
| --- | --- | --- | --- | --- |
| sehat | 43 | tanpa anomali | 81% | 60% |
| dana_mahal | 13 | cof | 92% | 92% |
| dpk_menurun | 19 | dpk | 63% | 79% |
| kredit_memburuk | 10 | coc, ckpn, bopo | 90% | 100% |
| tidak_efisien | 14 | cir, bopo | 100% | 100% |
| tumbuh_agresif | 8 | coc, ckpn | 38% | 75% |

"Lewat skor UKO" memakai ambang 1σ per metrik, sehingga sebagian UKO `sehat` ikut punya satu skor ≥ 1. Klaster menyaring itu: UKO hanya masuk klaster anomali bila pola skornya mirip anggota klaster tersebut.

Jumlah UKO per skenario dan klaster:

| Skenario | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 1 | 12 | 0 | 0 | 0 | 0 | 0 |
| dpk_menurun | 3 | 3 | 12 | 0 | 1 | 0 | 0 |
| korporat_volatil | 3 | 1 | 1 | 0 | 0 | 0 | 0 |
| kredit_memburuk | 1 | 0 | 0 | 2 | 0 | 7 | 0 |
| pemulihan | 13 | 1 | 2 | 0 | 0 | 0 | 0 |
| sehat | 35 | 3 | 3 | 0 | 2 | 0 | 0 |
| tidak_efisien | 0 | 0 | 0 | 0 | 9 | 0 | 5 |
| tumbuh_agresif | 5 | 0 | 0 | 2 | 0 | 1 | 0 |
