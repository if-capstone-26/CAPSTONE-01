# Format data dashboard UKO untuk backend

Sejak PR #61, dashboard UKO di frontend (issue #55) sudah ambil data dari `GET /uko/:code` untuk periode `dtd`, `mtd`, `mom`, `ytd`, dan `yoy`. Yang dipakai dari backend: nama unit, area, region, tanggal data, status, peringatan EWS, kartu DPK, grafik DPK IWS, dan rincian DPK (`dpkBreakdown`). Grafik DPK NWS Total dihitung di frontend dari Tabungan + Giro NWS + Deposito NWS.

Bagian yang belum ada datanya di backend diatur seperti ini supaya angkanya tetap masuk akal:
- Total OS, grafik pinjaman, dan CKPN masih pakai data contoh dari `frontend/src/mocks/ukoDashboard.js`. Nilainya disesuaikan dengan besar DPK unit, dan tanggal grafiknya mengikuti tanggal data DPK.
- KOL2, NPL, dan rasio keuangan (COF, COC, CIR, BOPO) ditulis "Menunggu data", karena angka contohnya bisa bertabrakan dengan angka di teks peringatan EWS.
- Ringkasan kondisi disusun dari peringatan EWS yang aktif.

Penggabungannya ada di `frontend/src/services/ukoDashboardMapper.js`.

## Catatan untuk backend: waktu "Diperbarui"

Di header dashboard ada teks "Data 31 Okt 2026 · Diperbarui 1 Nov 2026, 06:00 WIB". Sekarang `GET /uko/:code` cuma kirim `uko.dataAsOf`, isinya tanggal data terakhir di CSV ditambah jam 06:00 (contohnya `2026-10-31T06:00:00+07:00`). Kalau nilai ini dipakai untuk "Diperbarui" juga, hasilnya jadi aneh: data 31 Okt seolah sudah diperbarui jam 6 pagi di hari yang sama.

Jadi untuk sementara frontend menghitung sendiri waktu "Diperbarui", yaitu besok pagi jam 06:00 setelah tanggal data, mengikuti pola di desain Figma (data H-1, diproses pagi berikutnya). Waktu ini belum tentu sama dengan waktu proses yang sebenarnya.

Usulan: backend menambahkan `uko.updatedAt` berisi waktu data terakhir benar-benar diproses, misalnya waktu job EWS terakhir selesai, dalam format ISO seperti `2026-11-01T06:12:00+07:00`. Kalau field ini sudah dikirim, frontend otomatis memakainya dan tidak menghitung sendiri lagi.

Nanti kalau backend sudah kirim semua data dengan format di bawah ini, di frontend tinggal ganti fungsi `getUkoDashboard` dan `getConditionSummary` di `frontend/src/services/ukoService.js`.

## Data dashboard

Usulan endpoint: `GET /uko/:code/dashboard`

```json
{
  "unit": {
    "code": "1005", "name": "UNIT Medan 1 1 2", "type": "UNIT",
    "area": "Area Medan 1", "region": "Region 1 (Sumatera Utara)",
    "hasLoans": true,
    "hasCorporateFunds": true,
    "dataDate": "2026-10-31",
    "updatedAt": "2026-11-01T06:00:00+07:00"
  },
  "status": { "level": "kritis", "activeAlerts": 3 },
  "alerts": [
    { "id": "dpk-iws", "level": "kritis",
      "title": "DPK IWS 78,9% dari target RKAP",
      "description": "Turun 12% dalam 7 hari; di luar kebiasaan sejak 6 Sep." }
  ],
  "periods": [
    { "id": "dtd", "label": "DtD", "available": true, "rangeLabel": "7 Sep – 8 Sep",       "compareLabel": "dibanding kemarin",                "density": "harian" },
    { "id": "mtd", "label": "MtD", "available": true, "rangeLabel": "1 – 8 Sep",           "compareLabel": "dibanding akhir bulan lalu",       "density": "harian" },
    { "id": "mom", "label": "MoM", "available": true, "rangeLabel": "8 Agu – 8 Sep",       "compareLabel": "dibanding 8 Agu",                  "density": "harian" },
    { "id": "ytd", "label": "YtD", "available": true, "rangeLabel": "Jan – Sep 2026",      "compareLabel": "dibanding akhir tahun lalu",       "density": "bulanan" },
    { "id": "yoy", "label": "YoY", "available": true, "rangeLabel": "Sep 2025 – Sep 2026", "compareLabel": "dibanding akhir September tahun lalu", "density": "bulanan" }
  ],
  "kpis": {
    "dpk":     { "value": { "dtd": 1420000000, "mtd": 1420000000, "mom": 1610000000, "ytd": 1420000000, "yoy": 1420000000 }, "target": 1800000000, "status": "kritis", "change": { "dtd": -1.2, "mtd": -9, "mom": 0.8, "ytd": 5, "yoy": 7.4 } },
    "totalOs": { "value": { "dtd": 1030000000, "mtd": 1030000000, "mom": 1010000000, "ytd": 1030000000, "yoy": 1030000000 }, "target": 1200000000, "status": "peringatan", "change": { "dtd": 0.3, "mtd": 2.8, "mom": 1.1, "ytd": 12, "yoy": 15 },
                 "risks": [ { "id": "KOL2", "value": 3.1, "max": 5, "status": "normal" },
                            { "id": "NPL",  "value": 2.2, "max": 3, "status": "normal" } ] },
    "ckpn":    { "value": 44200000, "change": 5700000,
                 "compareLabel": "vs periode sama tahun lalu", "sinceLabel": "Total sejak 1 Jan 2026" }
  },
  "charts": {
    "dpk":  { "IWS": { "Total": {}, "Tabungan": {}, "Giro": {}, "Deposito": {}, "CASA": {} },
              "NWS": { "Total": {}, "Tabungan": {}, "Giro": {}, "Deposito": {}, "CASA": {} } },
    "loan": { "Total": {}, "Mikro": {}, "Konsumer": {} },
    "risk": { "KOL2": {}, "NPL": {} },
    "ckpn": {}
  },
  "ratios": [
    { "id": "cof", "name": "COF", "description": "Cost of Fund · akumulasi sejak Januari",
      "value": 1.0, "change": -0.2, "compareLabel": "vs periode sama tahun lalu",
      "reference": "Semakin kecil semakin baik", "higherIsBetter": false }
  ],
  "ratiosAsOf": "2026-09-08"
}
```

Teks seperti `2 – 8 Sep` dan `Cost of Fund · akumulasi sejak Januari` di atas memang teks yang tampil di layar, jadi ditulis apa adanya.

Penjelasan tiap bagian:
- `unit.type` isinya `UNIT`, `KCP`, `CABANG`, atau `KANTOR KAS`.
- `unit.hasLoans` diisi `false` untuk Kantor Kas, karena Kantor Kas tidak punya OS, KOL2, NPL, CKPN, dan COC.
- `unit.hasCorporateFunds` diisi `false` kalau DPK IWS sama dengan DPK NWS (Kantor Kas). Kalau begitu, `charts.dpk` cukup berisi satu jenis saja.
- `unit.dataDate` adalah tanggal posisi data, yaitu H-1.
- `status.level` dan `level` di `alerts` isinya `kritis`, `peringatan`, atau `normal`. Status ini dihitung di backend. Dari `GET /uko/:code` sekarang isinya `critical`, `warning`, dan `info`, jadi di frontend diterjemahkan dulu ke `kritis`, `peringatan`, dan `normal`.
- Setiap grafik di `charts` isinya `unit` (`rupiah` atau `percent`), `target` (angka, atau null kalau tidak ada), dan `periods` untuk `dtd`, `mtd`, `mom`, `ytd`, dan `yoy`. Tiap periode berisi `axis` (nilai minimum dan maksimum sumbu Y) dan `points`, contohnya `{ "date": "2026-09-02", "value": 1610000000, "anomaly": false }`. `mom` berisi titik harian dari 31 hari sebelum tanggal data sampai tanggal data (32 titik) dan dibandingkan dengan tanggal yang sama bulan lalu. Untuk `ytd` dan `yoy`, tanggalnya pakai format bulan seperti `"2026-01"` (posisi akhir bulan).
- `charts.loan` ditambah `"Small"` untuk KC dan KCP.
- Di `charts.risk`, `target` adalah batas maksimum dalam persen.
- `charts.ckpn` adalah akumulasi sejak 1 Januari dan tidak punya target.
- `ratios` juga berisi COC (akumulasi sejak Januari), serta CIR dan BOPO (bulan berjalan, dibandingkan bulan lalu). Kalau rasionya tidak berlaku, misalnya COC di Kantor Kas, isi `"value": null` dan `"note": "Tidak berlaku · tanpa pinjaman"`.

Yang perlu diperhatikan:
- Nilai rupiah ditulis utuh dalam rupiah. Rasio, KOL2, dan NPL ditulis dalam persen, jadi 3.1 artinya 3,1%.
- Persentase capaian dihitung di frontend dari `value` dibagi `target`. Kalau `target` masih null, frontend menampilkan "Target belum tersedia".
- Status EWS dihitung di backend, frontend hanya menampilkan.
- Rumus rasio mengikuti desain. COF dan COC dihitung dari awal Januari dan tidak disetahunkan. CIR adalah beban operasional (sudah termasuk beban bunga) dibagi NII. CIR dan BOPO dihitung per bulan berjalan.

## Ringkasan kondisi

Usulan endpoint: `GET /uko/:code/summary`

```json
{ "generatedAt": "2026-09-09",
  "prioritas": "Mulai dari DPK: tahan dana Tabungan dan Giro ritel, penyumbang penurunan terbesar.",
  "masihAman": "Kualitas pinjaman terjaga: KOL2 3,1% dan NPL 2,2% di bawah batas maksimum.",
  "perluDiperhatikan": "CKPN naik 5,7 jt dan COC naik 0,1 poin dibanding periode yang sama tahun lalu." }
```

## Peringatan yang sudah dilihat

Ini untuk badge angka di lonceng dan pop-up yang muncul sendiri waktu dashboard dibuka. Rencananya disimpan per pengguna di backend. Karena API-nya belum ada, untuk sementara frontend menyimpannya di localStorage browser (`frontend/src/services/alertSeenService.js`).

Usulan API:
- `GET /alerts/seen?unit=1005`, hasilnya daftar peringatan yang sudah dilihat, contohnya `["dpk-iws:kritis", "dpk-nws:kritis", "total-os:peringatan"]`.
- `POST /alerts/seen` dengan isi `{ "unit": "1005", "keys": [...] }`. Dipanggil waktu lonceng diklik atau pop-up ditutup.

Badge dan pop-up hanya muncul kalau ada peringatan aktif yang belum ada di daftar itu, misalnya ada metrik yang baru bermasalah atau statusnya semakin parah (dari Peringatan jadi Kritis).

## Dashboard Area (issue #52) dan akses berjenjang

Dashboard Area untuk Pimpinan Area (contohnya Agus Pratama, Area Medan 1) ambil semua datanya dengan satu request: `GET /areas/:code`. Isinya data agregat dan ringkasan tiap unit kerja di area itu.

Aturan akses (`backend/src/auth/jurisdiction.ts`):

| Peran | `GET /areas` | `GET /areas/:code` |
| --- | --- | --- |
| Pimpinan Area | hanya areanya sendiri | areanya sendiri; area lain `403` |
| Pimpinan Regional | semua area di regionnya | area di regionnya; region lain `403` |
| Pimpinan UKO | `403` | `403` |

Kode area yang tidak ada dibalas `404`. Data tiap unit tetap diambil lewat aturan akses UKO, jadi unit di luar wilayah pengguna tidak pernah ikut terhitung.

Yang dipakai dari tiap unit: nama, kode, status, peringatan EWS, DPK IWS (KPI `dpk`), DPK NWS (Tabungan + Giro NWS + Deposito NWS dari `dpkBreakdown`), serta Total OS, KOL2, NPL, dan CKPN dari KPI `kredit`, `kol2`, `npl`, dan `ckpn` (data `ml/data`). Unit tanpa KPI `kredit` dianggap tidak menyalurkan pinjaman. KOL2 dan NPL gabungan dihitung sebagai rata-rata tertimbang dengan Total OS tiap unit. Target RKAP total area (DPK IWS, DPK NWS, Total OS) diambil dari `ml/data/rkap/rkap_area_bulanan.csv` untuk bulan data terakhir area itu (`area.dataAsOf`). Isinya masih **simulasi** (pertumbuhan 8–12% per tahun per area), dipakai untuk persen capaian dan urutan "Pencapaian RKAP terendah" di perbandingan antar area. Target tiap unit kerja diambil dari `ml/data/rkap/rkap_uko_bulanan.csv` untuk bulan data terakhir unit itu: target area dibagi ke unit-unitnya sesuai porsi saldo awal tahun, jadi jumlahnya sama persis dengan target area. Unit tanpa saldo awal tidak punya target (`null`), misalnya Total OS Kantor Kas atau unit yang baru buka. `GET /uko/:code` juga mengirim `targets` (`dpkIws`, `dpkNws`, `totalOs`), dan KPI `dpk` serta `kredit` membawa `target` yang sama. Kalau tabel RKAP tidak ada, semua target `null`.

Agregasinya ada di `backend/src/area/area-dashboard.ts`; frontend hanya memetakan hasilnya di `frontend/src/services/areaDashboardMapper.js`.

Setiap `dpkIws`, `dpkNws`, `totalOs`, `kol2`, dan `npl` (di `totals` maupun tiap unit) juga membawa `growth`: perubahan per periode `dtd`, `mtd`, `mom`, `ytd`, `yoy`, dengan jendela dan titik banding yang sama dengan pilihan periode di dashboard UKO. DPK dan Total OS dalam persen, sedangkan KOL2 dan NPL dalam poin persentase (pp). Untuk total area, saldo dijumlahkan dulu sebelum dihitung persennya, dan KOL2/NPL dibandingkan sebagai rata-rata tertimbang Total OS di kedua titik. Nilainya `null` kalau titik banding tidak ada (misalnya YoY tanpa data tahun lalu). Bahan hitungnya ada di `positions` pada `GET /uko/:code`: nilai akhir periode (`current`) dan nilai titik banding (`baseline`) per periode, dibentuk di `backend/src/uko/data/period-positions.ts`. Perbandingan antar-area dan antar-unit kerja menampilkannya di bawah tiap baris, misalnya `DtD +0,1%` atau `MtD +0,5 pp`.

```json
{
  "area": { "code": "MEDAN-1", "name": "Area Medan 1",
            "region": { "code": "REGION-1", "name": "Region 1 (Sumatera Utara)" },
            "dataAsOf": "2026-10-31T06:00:00+07:00" },
  "totals": { "unitCount": 16, "loanUnitCount": 12, "noLoanUnitCount": 4,
              "dpkIws": { "value": 3116169024785, "target": 3144828149988,
                          "growth": { "dtd": 0.1, "mtd": 1.4, "mom": 1.4, "ytd": 8.9, "yoy": 1.7 } },
              "dpkNws": { "value": 2476200459353, "target": 2708213877995 },
              "totalOs": { "value": 2952175321580, "target": 2970743560685 },
              "kol2": { "value": 4.9, "max": 5,
                        "growth": { "dtd": 0, "mtd": 0.5, "mom": 0.5, "ytd": 0.85, "yoy": 1.3 } },
              "npl": { "value": 2.62, "max": 3 },
              "ckpn": { "value": 81736629664, "change": 23470744662 } },
  "units": [
    { "code": "1005", "name": "UNIT Medan 1 1 2", "hasLoans": true,
      "status": { "level": "critical", "label": "Perlu tindakan", "activeAlerts": 1 },
      "alerts": [ { "id": "dpk-band-2026-10-30", "severity": "critical", "title": "…", "description": "…" } ],
      "dataAsOf": "2026-10-31T06:00:00+07:00",
      "dpkIws":  { "value": 190000000000, "target": 97155498088 },
      "dpkNws":  { "value": 150000000000, "target": 95048041648 },
      "totalOs": { "value": 96954224383, "target": 95889594596 },
      "kol2": { "value": 8.45, "max": 5 },
      "npl":  { "value": 2.1, "max": 3 },
      "ckpn": { "value": 2848101907, "change": 900000000 } }
  ]
}
```

Untuk Kantor Kas, `hasLoans` diisi `false`, lalu `totalOs`, `kol2`, `npl`, dan `ckpn` diisi `null`.

## Drill-down dari dashboard Area (issue #49)

Pimpinan Area bisa klik kartu unit, baris tabel, atau nama unit di dropdown lonceng untuk membuka detail unit di alamat `/unit/:code` (contohnya `/unit/1005`). Halaman ini memakai komponen dashboard UKO yang sama, dalam mode lihat saja.

Data yang dipakai:
- `GET /uko/:code?period=dtd|mtd|mom|ytd|yoy`, sama seperti dashboard UKO. Kalau backend membalas 403, frontend menampilkan "Anda tidak memiliki akses ke unit kerja ini". Kalau 404, frontend menampilkan "Data dashboard unit ini belum tersedia".
- `GET /selections?ukoCode=:code` untuk bagian "Tindakan yang dipilih Pimpinan UKO". Frontend mengambil pilihan dari run terbaru, lalu menampilkan nama pemilih dan waktunya.

Yang belum bisa ditampilkan: kalimat "N rekomendasi lain tidak dipilih" di desain Figma, karena Pimpinan Area belum bisa membaca isi run rekomendasi milik unit (endpoint `/recommendations/runs/:id` hanya untuk Pimpinan UKO). Kalau nanti `GET /selections` ikut mengirim jumlah item di run itu, kalimat ini bisa ditambahkan.
