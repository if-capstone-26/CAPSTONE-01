# Evaluasi Anomaly Clustering UKO

Dibuat oleh `scripts/run_clustering.py` (model `anomaly-kmeans-v2`) untuk posisi **2026-10-31**: 128 UKO dikelompokkan ke **7 klaster** dari K-Means k = 7 (silhouette 0,356). Regional Office tidak ikut karena bukan UKO.

## Metode

Hybrid **rules + K-Means**:

1. **Fitur.** Satu nilai per metrik per UKO, dipotong berdasarkan tanggal dari CSV harian. Kondisi terkini = 90 hari kalender terakhir; pertumbuhan DPK / Kredit dibandingkan dengan baseline rata-rata musim yang sama setahun sebelumnya supaya lonjakan sesaat tahun lalu tidak menjadi base effect.
2. **Skor anomali (rules).** Robust z terhadap semua UKO: (nilai − median) / (MAD × 1,4826), hanya ke arah buruk, dipotong ke 0–6. Skor ≥ 1 = anomali (warning), ≥ 2 = critical, sama dengan level 1σ / 2σ rule `history` di EWS. Kasus terburuk langsung mendapat skor 6: penyebut ≤ 0 (pendapatan bunga bersih atau pendapatan operasional ≤ 0 untuk CIR / BOPO, kredit habis untuk CoC), saldo DPK / Kredit per tanggal posisi yang sudah 0 dari baseline positif (walaupun rata-rata 30 harinya belum 0), dan beban CKPN yang menjadi positif dari baseline ≤ 0. Skor 0 hanya untuk metrik yang memang tidak berlaku: metrik kredit di Kantor Kas atau UKO tanpa kredit sejak awal baseline, dan UKO yang dibuka setelah awal window metrik itu.
3. **Clustering.** K-Means pada vektor skor; k dipilih dari 4–10: silhouette tertinggi di antara k yang klasternya menamai setiap metrik yang critical di ≥ 5 UKO (silhouette di rentang ini hampir datar, sehingga tanpa syarat ini satu jenis anomali yang umum bisa terlebur ke Normal). Pusat yang semua skornya < 1 digabung menjadi satu klaster "Normal" (id 0); pusat lain menjadi klaster anomali, diurutkan dari yang paling ringan ke yang paling berat. Penempatan UKO selalu lewat `predict`, sehingga jumlah anggota di model JSON sama dengan CSV: pusat terdekat, kecuali klaster itu tidak menyebut satu pun metrik critical (skor ≥ 2) UKO tersebut (Normal tidak menyebut apa pun). UKO seperti itu dipindah ke klaster anomali terdekat yang menyebut metrik critical terparahnya (lalu berikutnya), atau ke klaster anomali terdekat bila tidak ada, sehingga UKO critical tidak pernah berlabel Normal walau anomalinya terlalu jarang untuk punya klaster sendiri (#101).
4. **Label (rules).** Klaster anomali dinamai dari maksimal 3 metrik dengan skor pusat ≥ 1 (mis. "CIR tinggi, BOPO tinggi"). Urgensi klaster = level skor pusat tertingginya.

Skenario di `meta/uko_profile.csv` hanya dipakai untuk evaluasi di bawah, tidak pernah menjadi input.

| Metrik | Fitur | Arah buruk | Berlaku untuk |
| --- | --- | --- | --- |
| CIR | beban non-bunga / pendapatan bunga bersih, dihitung sekali dari komponen yang dijumlah selama 90 hari kalender terakhir | naik | semua UKO |
| CoC | beban CKPN disetahunkan / rata-rata outstanding kredit, dihitung sekali dari komponen yang dijumlah selama 90 hari kalender terakhir | naik | UKO yang punya kredit |
| CoF | beban bunga disetahunkan / rata-rata DPK, dihitung sekali dari komponen yang dijumlah selama 90 hari kalender terakhir | naik | semua UKO |
| BOPO | beban operasional / pendapatan operasional, dihitung sekali dari komponen yang dijumlah selama 90 hari kalender terakhir | naik | semua UKO |
| CKPN | perubahan log laju beban CKPN harian 90 hari terakhir vs 180 hari tepat sebelumnya | naik | UKO yang punya kredit |
| DPK | pertumbuhan log rata-rata saldo 30 hari terakhir vs rata-rata 90 hari yang berpusat di tanggal yang sama 365 hari sebelumnya (DPK) | turun | semua UKO |
| Kredit | pertumbuhan log rata-rata saldo 30 hari terakhir vs rata-rata 90 hari yang berpusat di tanggal yang sama 365 hari sebelumnya (outstanding kredit) | turun | UKO yang punya kredit |

## Pemilihan jumlah klaster

| k | Silhouette | Inertia | Anomali wajib tanpa klaster | Dipilih |
| --- | --- | --- | --- | --- |
| 4 | 0,365 | 337,7 | CoF |  |
| 5 | 0,362 | 286,5 | CoF |  |
| 6 | 0,347 | 239,2 | – |  |
| 7 | 0,356 | 212,2 | – | ✅ |
| 8 | 0,337 | 187,8 | – |  |
| 9 | 0,328 | 173,7 | – |  |
| 10 | 0,319 | 159,2 | – |  |

## Profil klaster

Skor rata-rata (robust z ke arah buruk) per metrik:

| Klaster | Label | Urgensi | Jumlah UKO | Pusat K-Means | Skor CIR | Skor CoC | Skor CoF | Skor BOPO | Skor CKPN | Skor DPK | Skor Kredit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Normal | info | 59 | 1 | 0,18 | 0,24 | 0,07 | 0,18 | 0,25 | 0,19 | 0,16 |
| 1 | CoF tinggi | warning | 22 | 1 | 0,30 | 0,13 | 1,79 | 0,37 | 0,21 | 0,37 | 0,25 |
| 2 | DPK turun | critical | 19 | 1 | 0,23 | 0,24 | 0,34 | 0,25 | 0,51 | 2,47 | 0,29 |
| 3 | CIR tinggi | critical | 10 | 1 | 2,72 | 0,00 | 0,11 | 0,29 | 0,00 | 0,34 | 0,00 |
| 4 | BOPO tinggi, CoC tinggi, Kredit turun | critical | 9 | 1 | 0,77 | 3,63 | 0,47 | 3,49 | 0,33 | 0,11 | 0,99 |
| 5 | CIR tinggi, BOPO tinggi, Kredit turun | critical | 5 | 1 | 4,48 | 0,28 | 0,31 | 2,37 | 0,59 | 0,12 | 1,11 |
| 6 | CKPN naik | critical | 4 | 1 | 0,83 | 0,05 | 0,35 | 0,69 | 3,91 | 0,54 | 0,37 |

Median nilai metrik anggota klaster (rasio dalam %, DPK / Kredit / CKPN = perubahan log, ∞ = penyebut ≤ 0):

| Klaster | Label | CIR | CoC | CoF | BOPO | CKPN | DPK | Kredit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Normal | 46,8% | 3,7% | 2,2% | 75,9% | 12,0% | 3,0% | 8,9% |
| 1 | CoF tinggi | 49,4% | 3,4% | 3,0% | 81,5% | 7,5% | 2,4% | 7,7% |
| 2 | DPK turun | 50,5% | 4,1% | 2,4% | 83,0% | 35,3% | -16,2% | 8,3% |
| 3 | CIR tinggi | 75,3% | 3,9% | 2,1% | 83,3% | 15,4% | 3,3% | 9,4% |
| 4 | BOPO tinggi, CoC tinggi, Kredit turun | 53,4% | 8,5% | 2,4% | 131,6% | 13,0% | 1,9% | 2,9% |
| 5 | CIR tinggi, BOPO tinggi, Kredit turun | 92,9% | 3,0% | 2,5% | 115,7% | -4,2% | 3,9% | 1,0% |
| 6 | CKPN naik | 53,8% | 3,3% | 2,5% | 92,5% | 149,1% | 0,2% | 6,8% |
| – | Median semua UKO | 50,4% | 3,9% | 2,4% | 82,6% | 15,6% | 1,3% | 7,9% |

Sebaran tipe kantor per klaster:

| Tipe kantor | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CABANG | 5 | 6 | 3 | 1 | 1 | 0 | 0 |
| KANTOR KAS | 16 | 6 | 1 | 9 | 0 | 0 | 0 |
| KCP | 10 | 7 | 4 | 0 | 5 | 3 | 3 |
| UNIT | 28 | 3 | 11 | 0 | 3 | 2 | 1 |

## Evaluasi terhadap skenario

Adjusted Rand index **0,338**, NMI **0,478**. Nilai ini wajar di bawah 1: skenario `pemulihan` sudah pulih di akhir data (fitur hanya melihat kondisi terkini), `korporat_volatil` adalah volatilitas harian yang tidak diukur oleh fitur level, `tumbuh_agresif` saat ini terutama terlihat sebagai kredit yang tumbuh cepat (arah baik) dengan CoC yang baru sedikit naik, dan sebagian kantor berskenario mendapat parameter acak yang ringan. Ukuran yang lebih relevan adalah apakah anomali yang ditanam ikut muncul:

| Skenario | Jumlah UKO | Anomali yang diharapkan | Terdeteksi lewat klaster | Terdeteksi lewat skor UKO |
| --- | --- | --- | --- | --- |
| sehat | 43 | tanpa anomali | 81% | 63% |
| dana_mahal | 13 | cof | 85% | 92% |
| dpk_menurun | 19 | dpk | 58% | 79% |
| kredit_memburuk | 10 | coc, ckpn, bopo | 80% | 100% |
| tidak_efisien | 14 | cir, bopo | 100% | 100% |
| tumbuh_agresif | 8 | coc, ckpn | 12% | 50% |

"Lewat skor UKO" memakai ambang 1σ per metrik, sehingga sebagian UKO `sehat` ikut punya satu skor ≥ 1. Klaster menyaring itu: UKO hanya masuk klaster anomali bila pola skornya mirip anggota klaster tersebut.

Jumlah UKO per skenario dan klaster:

| Skenario | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dana_mahal | 1 | 11 | 1 | 0 | 0 | 0 | 0 |
| dpk_menurun | 3 | 4 | 11 | 1 | 0 | 0 | 0 |
| korporat_volatil | 2 | 2 | 1 | 0 | 0 | 0 | 0 |
| kredit_memburuk | 0 | 1 | 1 | 0 | 8 | 0 | 0 |
| pemulihan | 11 | 1 | 1 | 0 | 0 | 0 | 3 |
| sehat | 35 | 3 | 4 | 0 | 0 | 0 | 1 |
| tidak_efisien | 0 | 0 | 0 | 9 | 0 | 5 | 0 |
| tumbuh_agresif | 7 | 0 | 0 | 0 | 1 | 0 | 0 |
