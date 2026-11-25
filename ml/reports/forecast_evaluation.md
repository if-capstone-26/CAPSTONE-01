# Evaluasi Prediksi t+1

Data sampai 2026-10-31; backtest 28 hari terakhir, tiap hari diprediksi dari riwayat sebelumnya.
Model yang diuji: chronos, ewma, naive. Rentang prediksi = kuantil 10–90%, jadi cakupan ideal ≈ 80%.

WAPE = Σ|aktual − prediksi| / Σ|aktual| (lebih kecil lebih baik). Per seri dipakai model dengan WAPE
terendah; jika seri tidak bisa dinilai, dipakai `naive`. Jalankan ulang pada data asli saat serah terima.

| Seri | WAPE chronos (%) | WAPE ewma (%) | WAPE naive (%) | Cakupan chronos (%) | Cakupan ewma (%) | Cakupan naive (%) | Model dipakai |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DPK IWS | 0.734 | 0.669 | 0.618 | 84.8 | 79.9 | 76.1 | naive |
| DPK NWS | 0.292 | 0.256 | 0.245 | 89.0 | 79.7 | 76.8 | naive |
| Tabungan | 0.293 | 0.27 | 0.267 | 88.8 | 81.4 | 77.7 | naive |
| Giro IWS | 1.836 | 1.759 | 1.575 | 83.6 | 81.6 | 75.5 | naive |
| Giro NWS | 0.591 | 0.554 | 0.519 | 86.3 | 79.9 | 75.9 | naive |
| Deposito IWS | 0.945 | 0.86 | 0.761 | 85.9 | 80.6 | 75.7 | naive |
| Deposito NWS | 0.342 | 0.262 | 0.232 | 90.1 | 79.4 | 75.8 | naive |
| CASA IWS | 0.676 | 0.644 | 0.599 | 84.7 | 81.1 | 77.0 | naive |
| CASA NWS | 0.314 | 0.281 | 0.272 | 88.1 | 80.4 | 77.2 | naive |
| Total OS | 0.261 | 0.24 | 0.212 | 85.2 | 75.0 | 71.5 | naive |
| OS Mikro | 0.273 | 0.242 | 0.214 | 84.6 | 74.5 | 71.5 | naive |
| OS Small | 0.329 | 0.307 | 0.272 | 83.0 | 73.6 | 69.8 | naive |
| OS Konsumer | 0.203 | 0.183 | 0.163 | 87.4 | 75.3 | 73.2 | naive |
| KOL2 (%) | 1.848 | 1.564 | 1.366 | 79.3 | 84.0 | 78.7 | naive |
| NPL (%) | 1.348 | 1.237 | 1.068 | 82.0 | 78.9 | 76.5 | naive |
| CKPN | 2.7 | 0.019 | 0.158 | 90.4 | 99.1 | 72.1 | ewma |
