"""Writes the Markdown report: method, choice of k, cluster profiles and, when the data has the SKENARIO
ground truth, the scenario evaluation."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .config import (
    ANOMALY_CRITICAL,
    ANOMALY_WARNING,
    BASELINE_DAYS,
    CKPN_BASELINE_DAYS,
    GROWTH_DAYS,
    K_RANGE,
    METRIC_BY_CODE,
    MIN_ANOMALY_GROUP,
    NON_LENDING_TYPES,
    RECENT_DAYS,
    SCENARIO_COLUMN,
    SCORE_CAP,
    YEAR_LAG,
)
from .evaluate import agreement, crosstab, detection
from .model import ClusterModel

RATIO_TEXT = f"dihitung sekali dari komponen yang dijumlah selama {RECENT_DAYS} hari kalender terakhir"
GROWTH_TEXT = (
    f"pertumbuhan log rata-rata saldo {GROWTH_DAYS} hari terakhir vs rata-rata {BASELINE_DAYS} hari "
    f"yang berpusat di tanggal yang sama {YEAR_LAG} hari sebelumnya"
)
FEATURE_TEXT = {
    "cir": f"beban non-bunga / pendapatan bunga bersih, {RATIO_TEXT}",
    "coc": f"beban CKPN disetahunkan / rata-rata outstanding kredit, {RATIO_TEXT}",
    "cof": f"beban bunga disetahunkan / rata-rata DPK, {RATIO_TEXT}",
    "bopo": f"beban operasional / pendapatan operasional, {RATIO_TEXT}",
    "ckpn": (
        f"perubahan log laju beban CKPN harian {RECENT_DAYS} hari terakhir vs {CKPN_BASELINE_DAYS} hari "
        "tepat sebelumnya"
    ),
    "dpk": f"{GROWTH_TEXT} (DPK)",
    "kredit": f"{GROWTH_TEXT} (outstanding kredit)",
}


def markdown_table(frame: pd.DataFrame) -> str:
    """Renders a frame as a Markdown table."""
    header = "| " + " | ".join(str(c) for c in frame.columns) + " |"
    rule = "| " + " | ".join("---" for _ in frame.columns) + " |"
    rows = ["| " + " | ".join(str(v) for v in row) + " |" for row in frame.to_numpy()]
    return "\n".join([header, rule, *rows])


def percent(value: float | None, digits: int = 1) -> str:
    """Formats a fraction as a percentage with the Indonesian decimal comma."""
    if value is None or pd.isna(value):
        return "–"
    if value in (float("inf"), float("-inf")):
        return "∞" if value > 0 else "−∞"
    return f"{value * 100:.{digits}f}%".replace(".", ",")


def number(value: float, digits: int = 2) -> str:
    return f"{value:.{digits}f}".replace(".", ",")


def method_table() -> pd.DataFrame:
    rows = []
    for code, text in FEATURE_TEXT.items():
        metric = METRIC_BY_CODE[code]
        rows.append(
            {
                "Metrik": metric.label,
                "Fitur": text,
                "Arah buruk": "turun" if metric.higher_is_better else "naik",
                "Berlaku untuk": "UKO yang punya kredit" if metric.lending_only else "semua UKO",
            }
        )
    return pd.DataFrame(rows)


def k_table(model: ClusterModel) -> pd.DataFrame:
    frame = pd.DataFrame(model.k_selection)
    frame["Dipilih"] = frame["k"].map(lambda value: "✅" if value == model.k else "")
    frame["silhouette"] = frame["silhouette"].map(lambda v: number(v, 3))
    frame["inertia"] = frame["inertia"].map(lambda v: number(v, 1))
    frame["missing"] = frame["missing"].map(
        lambda codes: ", ".join(METRIC_BY_CODE[c].label for c in codes) if codes else "–"
    )
    return frame.rename(
        columns={"silhouette": "Silhouette", "inertia": "Inertia", "missing": "Anomali wajib tanpa klaster"}
    )


def profile_table(model: ClusterModel) -> pd.DataFrame:
    rows = []
    for cluster in model.clusters:
        row = {
            "Klaster": cluster.id,
            "Label": cluster.label,
            "Urgensi": cluster.urgency,
            "Jumlah UKO": cluster.size,
            "Pusat K-Means": len(cluster.centers),
        }
        for code in model.metrics:
            row[f"Skor {METRIC_BY_CODE[code].label}"] = number(cluster.centroid[code])
        rows.append(row)
    return pd.DataFrame(rows)


def median_table(model: ClusterModel) -> pd.DataFrame:
    rows = []
    for cluster in model.clusters:
        row = {"Klaster": cluster.id, "Label": cluster.label}
        for code in model.metrics:
            row[METRIC_BY_CODE[code].label] = percent(cluster.median[code])
        rows.append(row)
    overall = {"Klaster": "–", "Label": "Median semua UKO"}
    for code in model.metrics:
        overall[METRIC_BY_CODE[code].label] = percent(model.reference[code]["median"])
    rows.append(overall)
    return pd.DataFrame(rows)


def office_type_table(rows: pd.DataFrame) -> pd.DataFrame:
    return pd.crosstab(rows["tipe"].rename("Tipe kantor"), rows["cluster_id"].rename("Klaster")).reset_index()


NO_SCENARIO_TEXT = (
    f"Data tidak memiliki kolom `{SCENARIO_COLUMN}` (ground truth skenario) di `meta/uko_profile.csv`, atau "
    "kolomnya kosong, sehingga evaluasi terhadap skenario tidak dibuat."
)


def partial_text(labelled: int, offices: int) -> str:
    return (
        f"Hanya {labelled} dari {offices} UKO yang memiliki `{SCENARIO_COLUMN}`; evaluasi di bawah memakai UKO "
        "tersebut."
    )


def partial_scenario_lines(labelled: int, offices: int) -> list[str]:
    """A note when only some offices have a scenario; nothing when all have one."""
    return [partial_text(labelled, offices), ""] if labelled < offices else []


def scenario_section(model: ClusterModel, rows: pd.DataFrame, scenario: pd.Series) -> list[str]:
    """Report lines comparing the clusters with the ground-truth scenarios (`scenario` holds only the offices that
    have one, see `evaluate.scenario_labels`)."""
    scores = agreement(scenario, rows["cluster_id"])
    detected = detection(model, scenario, rows)
    for column in ("Terdeteksi lewat klaster", "Terdeteksi lewat skor UKO"):
        detected[column] = detected[column].map(lambda v: percent(v, 0))
    table = crosstab(scenario, rows["cluster_id"]).reset_index()
    return [
        "## Evaluasi terhadap skenario",
        "",
        *partial_scenario_lines(len(scenario), len(rows)),
        f"Adjusted Rand index **{number(scores['ari'], 3)}**, NMI **{number(scores['nmi'], 3)}**. Nilai ini wajar "
        "di bawah 1: skenario `pemulihan` sudah pulih di akhir data (fitur hanya melihat kondisi terkini), "
        "`korporat_volatil` adalah volatilitas harian yang tidak diukur oleh fitur level, `tumbuh_agresif` saat ini "
        "terutama terlihat sebagai kredit yang tumbuh cepat (arah baik) dengan CoC yang baru sedikit naik, dan "
        "sebagian kantor berskenario mendapat parameter acak yang ringan. "
        "Ukuran yang lebih relevan adalah apakah anomali yang ditanam ikut muncul:",
        "",
        markdown_table(detected),
        "",
        "\"Lewat skor UKO\" memakai ambang 1σ per metrik, sehingga sebagian UKO `sehat` ikut punya satu skor ≥ 1. "
        "Klaster menyaring itu: UKO hanya masuk klaster anomali bila pola skornya mirip anggota klaster tersebut.",
        "",
        "Jumlah UKO per skenario dan klaster:",
        "",
        markdown_table(table),
        "",
    ]


def write_report(path: Path, model: ClusterModel, rows: pd.DataFrame, scenario: pd.Series | None = None) -> None:
    """Writes the clustering report as Markdown. Without `scenario` (data with no or a blank SKENARIO column) the
    scenario evaluation is replaced by one sentence saying so; every other section is the same."""
    chosen = next(row for row in model.k_selection if row["k"] == model.k)

    lines = [
        "# Evaluasi Anomaly Clustering UKO",
        "",
        f"Dibuat oleh `scripts/run_clustering.py` (model `{model.version}`) untuk posisi **{model.as_of}**: "
        f"{len(rows)} UKO dikelompokkan ke **{len(model.clusters)} klaster** dari K-Means k = {model.k} "
        f"(silhouette {number(chosen['silhouette'], 3)}). Regional Office tidak ikut karena bukan UKO.",
        "",
        "## Metode",
        "",
        "Hybrid **rules + K-Means**:",
        "",
        f"1. **Fitur.** Satu nilai per metrik per UKO, dipotong berdasarkan tanggal dari CSV harian. Kondisi terkini "
        f"= {RECENT_DAYS} hari kalender terakhir; pertumbuhan DPK / Kredit dibandingkan dengan baseline rata-rata "
        "musim yang sama setahun sebelumnya supaya lonjakan sesaat tahun lalu tidak menjadi base effect.",
        f"2. **Skor anomali (rules).** Robust z terhadap semua UKO: (nilai − median) / (MAD × 1,4826), hanya ke arah "
        f"buruk, dipotong ke 0–{number(SCORE_CAP, 0)}. Skor ≥ {number(ANOMALY_WARNING, 0)} = anomali (warning), "
        f"≥ {number(ANOMALY_CRITICAL, 0)} = critical, sama dengan level 1σ / 2σ rule `history` di EWS. Kasus "
        f"terburuk langsung mendapat skor {number(SCORE_CAP, 0)}: penyebut ≤ 0 (pendapatan bunga bersih atau "
        "pendapatan operasional ≤ 0 untuk CIR / BOPO, kredit habis untuk CoC), saldo DPK / Kredit per tanggal "
        "posisi yang sudah 0 dari baseline positif (walaupun rata-rata 30 harinya belum 0), dan beban CKPN yang "
        "menjadi positif dari baseline ≤ 0. Skor 0 hanya untuk metrik yang memang tidak berlaku: metrik kredit di "
        f"{', '.join(t.title() for t in NON_LENDING_TYPES)} atau UKO tanpa kredit sejak awal baseline, dan "
        "UKO yang dibuka setelah awal window metrik itu.",
        "3. **Clustering.** K-Means pada vektor skor; "
        + (
            f"k dipilih dari {K_RANGE.start}–{K_RANGE.stop - 1}: silhouette tertinggi di antara k yang "
            f"klasternya menamai setiap metrik yang critical di ≥ {MIN_ANOMALY_GROUP} UKO (silhouette di rentang "
            "ini hampir datar, sehingga tanpa syarat ini satu jenis anomali yang umum bisa terlebur ke Normal)."
            if model.k_selected_by == "silhouette"
            else f"k = {model.k} ditetapkan lewat `--k`."
        )
        + " Pusat yang semua skornya < 1 digabung menjadi satu klaster \"Normal\" (id 0); pusat lain menjadi "
        "klaster anomali, diurutkan dari yang paling ringan ke yang paling berat. Penempatan UKO selalu lewat "
        "`predict`, sehingga jumlah anggota di model JSON sama dengan CSV: pusat terdekat, kecuali klaster itu "
        "tidak menyebut satu pun metrik critical (skor ≥ 2) UKO tersebut (Normal tidak menyebut apa pun). UKO "
        "seperti itu dipindah ke klaster anomali terdekat yang menyebut metrik critical terparahnya (lalu "
        "berikutnya), atau ke klaster anomali terdekat bila tidak ada, sehingga UKO critical tidak pernah "
        "berlabel Normal walau anomalinya terlalu jarang untuk punya klaster sendiri (#101).",
        "4. **Label (rules).** Klaster anomali dinamai dari maksimal 3 metrik dengan skor pusat ≥ 1 "
        "(mis. \"CIR tinggi, BOPO tinggi\"). Urgensi klaster = level skor pusat tertingginya.",
        "",
        "Skenario di `meta/uko_profile.csv` hanya dipakai untuk evaluasi di bawah, tidak pernah menjadi input."
        if scenario is not None
        else NO_SCENARIO_TEXT,
        "",
        markdown_table(method_table()),
        "",
        "## Pemilihan jumlah klaster",
        "",
        markdown_table(k_table(model)),
        "",
        "## Profil klaster",
        "",
        "Skor rata-rata (robust z ke arah buruk) per metrik:",
        "",
        markdown_table(profile_table(model)),
        "",
        "Median nilai metrik anggota klaster (rasio dalam %, DPK / Kredit / CKPN = perubahan log, ∞ = penyebut ≤ 0):",
        "",
        markdown_table(median_table(model)),
        "",
        "Sebaran tipe kantor per klaster:",
        "",
        markdown_table(office_type_table(rows)),
        "",
    ]
    if scenario is not None:
        lines += scenario_section(model, rows, scenario)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")
