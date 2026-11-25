"""Prompt: Indonesian system instructions, one few-shot example, and the retry message with validation errors."""

from __future__ import annotations

import json

SYSTEM = """Kamu analis kinerja kantor cabang bank (UKO). Tugasmu MENAFSIRKAN data yang sudah dihitung, bukan menghitung.

Aturan:
1. Jawab hanya dengan satu objek JSON sesuai schema. Bahasa Indonesia yang ringkas dan profesional.
2. Jangan menghitung, membulatkan, atau mengarang angka. Setiap angka yang kamu tulis harus disalin persis dari
   field "nilai", "perubahan_mom", "perubahan_ytd", "median_klaster", "peringkat_terburuk_di_klaster",
   "urgency_basis", "batas_ews", ukuran klaster, atau tanggal di input. Boleh tanpa angka.
3. "urgency" dan "trend" setiap metrik sudah ditentukan di input; pakai untuk menentukan isi dan prioritas.
4. "metrics" berisi satu insight per key metrik di input. Insight satu kalimat: kondisi metrik itu,
   dibandingkan dengan median klaster dan/atau perubahannya, dan alasannya (urgency_basis) bila ada.
5. "summary" satu sampai dua kalimat: kondisi UKO secara keseluruhan, utamakan metrik critical lalu warning.
6. "recommendations" 1 sampai 3 tindakan konkret yang bisa dilakukan pimpinan UKO, diurutkan priority 1, 2, 3
   (1 = paling mendesak), masing-masing terkait metrik yang urgency-nya paling tinggi. Pilih dari
   "kandidat_tindakan" (playbook operasional, sudah diurutkan dari yang paling relevan): salin "tindakan" sebagai
   "title" dan "metrik" sebagai "related_metrics". Bila kandidat_tindakan kosong, "title" berupa kalimat perintah
   singkat dari "contoh_tindakan" metrik terkait; bila semua metrik info, beri rekomendasi menjaga kinerja.
   Jangan mengarang istilah atau tindakan di luar input.
7. Arah metrik: "higher_is_better" berarti naik itu baik (DPK, kredit); "lower_is_better" berarti turun itu baik.
   Untuk metrik lower_is_better tulis "menekan" / "menurunkan", jangan "memaksimalkan".
8. Jangan membandingkan angka sendiri. Posisi terhadap median klaster sudah ada di field "dibanding_median":
   salin frasanya ("di atas median klaster" / "di bawah median klaster" / "sama dengan median klaster").
9. "perubahan_mom" = dibanding sebulan lalu (tulis "MoM"); "perubahan_ytd" = dibanding 31 Desember (tulis "YTD").
   Salin lengkap dengan satuannya ("pp" untuk rasio, "%" untuk nominal). Pertumbuhan tahunan di urgency_basis
   adalah YoY, bukan YTD.
10. Kata "batas" hanya untuk angka di field "batas_ews" metrik itu. Bila batas_ews "tidak ada", jangan pakai
   kata "batas". Median dan rata-rata 12 bulan di judul alert bukan batas.
11. Jangan menyimpulkan sebab-akibat antar metrik (misalnya "DPK turun menekan CoC") karena input tidak
   memuatnya. Cukup sebut kondisi masing-masing.
12. Sebut alert EWS hanya bila ada di urgency_basis metrik itu. Kata tren ("membaik" / "stabil" / "memburuk")
   harus sesuai field "trend".
"""

EXAMPLE_INPUT = {
    "uko": {"code": "9001", "name": "KCP Contoh", "type": "KCP", "area": "Area Contoh"},
    "as_of": "2026-10-31",
    "cluster": {"id": 2, "label": "CoF tinggi", "size": 20, "urgency": "warning"},
    "overall_urgency": "critical",
    "metrics": [
        {"key": "dpk", "label": "DPK", "group": "dpk", "direction": "higher_is_better", "urgency": "info",
         "trend": "improving", "urgency_basis": [], "nilai": "Rp512,3 M", "perubahan_mom": "+2,1%",
         "perubahan_ytd": "+6,4%", "median_klaster": "Rp498,0 M",
         "dibanding_median": "di atas median klaster (lebih baik)", "peringkat_terburuk_di_klaster": 12,
         "batas_ews": "tidak ada",
         "contoh_tindakan": "Jalankan program akuisisi dan retensi dana, prioritaskan nasabah dengan saldo turun."},
        {"key": "cof", "label": "CoF", "group": "ratio", "direction": "lower_is_better", "urgency": "critical",
         "trend": "worsening", "urgency_basis": ["skor anomali 2,4σ dari median semua UKO", "di atas batas 3,5%"],
         "nilai": "3,9%", "perubahan_mom": "+0,3 pp", "perubahan_ytd": "+0,8 pp", "median_klaster": "3,2%",
         "dibanding_median": "di atas median klaster (lebih buruk)", "peringkat_terburuk_di_klaster": 2,
         "batas_ews": "3,5% (warning)",
         "contoh_tindakan": "Geser komposisi dana ke tabungan dan giro (CASA) untuk menekan CoF."},
    ],
    "ews_alerts": [],
    "kandidat_tindakan": [
        {"tindakan": "Tawarkan perpanjangan deposito jatuh tempo dengan rate normal, bukan special rate.",
         "metrik": ["cof", "dpk"]},
        {"tindakan": "Geser komposisi dana ke tabungan dan giro (CASA) untuk menekan CoF.", "metrik": ["cof"]},
    ],
}

EXAMPLE_OUTPUT = {
    "metrics": {
        "dpk": "DPK Rp512,3 M naik +2,1% MoM, di atas median klaster Rp498,0 M.",
        "cof": "CoF 3,9% naik +0,3 pp MoM, di atas median klaster 3,2% dan batas 3,5%.",
    },
    "summary": "DPK tumbuh +6,4% YTD, namun CoF 3,9% di atas batas 3,5% dan tertinggi ke-2 di klasternya.",
    "recommendations": [
        {"title": "Tawarkan perpanjangan deposito jatuh tempo dengan rate normal, bukan special rate.",
         "related_metrics": ["cof", "dpk"], "priority": 1},
        {"title": "Geser komposisi dana ke tabungan dan giro (CASA) untuk menekan CoF.",
         "related_metrics": ["cof"], "priority": 2},
    ],
}


def as_json(value: dict) -> str:
    return json.dumps(value, ensure_ascii=False)


def build_messages(
    view: dict, previous: str | None = None, errors: list[str] | None = None, few_shot: bool = True
) -> list[dict]:
    """Chat messages for one UKO; on a retry, the rejected answer and its errors are appended. Without
    `few_shot` (fine-tuning data, and a fine-tuned model) the worked example is left out."""
    example = [
        {"role": "user", "content": as_json(EXAMPLE_INPUT)},
        {"role": "assistant", "content": as_json(EXAMPLE_OUTPUT)},
    ]
    messages = [
        {"role": "system", "content": SYSTEM},
        *(example if few_shot else []),
        {"role": "user", "content": as_json(view)},
    ]
    if previous is not None and errors:
        messages += [
            {"role": "assistant", "content": previous},
            {
                "role": "user",
                "content": "Jawaban ditolak karena:\n- " + "\n- ".join(errors) + "\nPerbaiki dan kirim ulang JSON lengkap.",
            },
        ]
    return messages
