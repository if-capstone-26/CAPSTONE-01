"""Markdown report for a ValidationResult."""

from __future__ import annotations

import pandas as pd

from . import config as cfg
from .validation import ValidationResult

SECTION_TITLES = {
    "acuan": (
        "Rasio UKO sehat vs acuan resmi",
        "Median UKO berskenario `sehat` pada posisi akhir data, dibandingkan dengan batas regulasi BI/OJK dan "
        "angka BRI FY2025 (konsolidasi). COF UKO wajar sedikit di bawah angka BRI karena BRI juga menanggung "
        "pendanaan wholesale yang lebih mahal. Rasio kredit hanya dihitung untuk UKO yang punya kredit.",
    ),
    "distribusi": (
        "Distribusi, fat tail & volatility clustering",
        "Return harian = perubahan log saldo pada hari kerja. Excess kurtosis > 0 berarti ekor lebih tebal dari "
        "distribusi normal; autokorelasi abs(return) > 0 berarti volatilitas mengelompok (GARCH). Saldo antar UKO "
        "menceng kanan sedangkan log-saldonya hampir simetris, ciri distribusi lognormal.",
    ),
    "korelasi": (
        "Korelasi perubahan harian per tingkat hierarki",
        "Rata-rata korelasi antar pasangan seri. Baris pertama membandingkan produk berbeda dalam satu UKO; baris "
        "lainnya membandingkan produk yang sama di UKO yang makin jauh hierarkinya.",
    ),
    "suku_bunga": (
        "Skenario suku bunga, porsi deposito & COF (akhir bulan)",
        "Bunga produk mengikuti BI-Rate dengan jeda. Saat bunga naik, dana bergeser dari CASA ke deposito sehingga "
        "COF naik; COF adalah rasio YTD sehingga kembali dihitung dari awal setiap Januari.",
    ),
    "skenario": (
        "Profil per skenario (median, posisi akhir data)",
        "Skenario adalah ground truth (`meta/uko_profile.csv`) untuk mengevaluasi hasil clustering.",
    ),
}


def _table(frame: pd.DataFrame) -> str:
    frame = frame.reset_index() if frame.index.name else frame
    header = "| " + " | ".join(map(str, frame.columns)) + " |"
    rule = "| " + " | ".join("---" for _ in frame.columns) + " |"
    rows = ["| " + " | ".join(str(v) for v in row) + " |" for row in frame.itertuples(index=False)]
    return "\n".join([header, rule, *rows])


def render_report(result: ValidationResult, source: str) -> str:
    passed = sum(c.passed for c in result.checks)
    lines = [
        "# Validasi dataset sintetis",
        "",
        f"Sumber: `{source}` · periode {cfg.START_DATE} s.d. {cfg.END_DATE} · seed {cfg.SEED}",
        "",
        "Dibuat otomatis oleh `python ml/scripts/validate_datasets.py`; jangan diedit manual.",
        "",
        f"## Ringkasan: {passed}/{len(result.checks)} cek lolos",
        "",
        "| Cek | Hasil | Detail |",
        "| --- | --- | --- |",
    ]
    lines += [f"| {c.name} | {'✅' if c.passed else '❌'} | {c.detail} |" for c in result.checks]
    for key, (title, note) in SECTION_TITLES.items():
        if key in result.sections:
            lines += ["", f"## {title}", "", note, "", _table(result.sections[key])]
    return "\n".join(lines) + "\n"
