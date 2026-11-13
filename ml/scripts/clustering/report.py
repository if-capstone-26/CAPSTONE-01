"""Writes the Markdown report: method, choice of k, cluster profiles and the scenario evaluation."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .config import (
    ANOMALY_CRITICAL,
    ANOMALY_WARNING,
    CKPN_DAYS,
    K_RANGE,
    METRIC_BY_CODE,
    RATIO_DAYS,
    SCORE_CAP,
    YEAR_LAG,
)
from .evaluate import agreement, crosstab, detection
from .model import ClusterModel

FEATURE_TEXT = {
    "cir": f"rata-rata CIR trailing 30 hari selama {RATIO_DAYS} hari kerja terakhir",
    "coc": f"rata-rata CoC trailing 30 hari selama {RATIO_DAYS} hari kerja terakhir",
    "cof": f"rata-rata CoF trailing 30 hari selama {RATIO_DAYS} hari kerja terakhir",
    "bopo": f"rata-rata BOPO trailing 30 hari selama {RATIO_DAYS} hari kerja terakhir",
    "ckpn": f"perubahan log beban CKPN {CKPN_DAYS} hari kerja terakhir vs periode yang sama {YEAR_LAG} hari kerja sebelumnya",
    "dpk": "pertumbuhan log saldo DPK year-over-year (rata-rata 20 hari kerja)",
    "kredit": "pertumbuhan log outstanding kredit year-over-year (rata-rata 20 hari kerja)",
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


def k_table(model: ClusterModel, k: int) -> pd.DataFrame:
    frame = pd.DataFrame(model.k_selection)
    frame["Dipilih"] = frame["k"].map(lambda value: "✅" if value == k else "")
    frame["silhouette"] = frame["silhouette"].map(lambda v: number(v, 3))
    frame["inertia"] = frame["inertia"].map(lambda v: number(v, 1))
    return frame.rename(columns={"silhouette": "Silhouette", "inertia": "Inertia"})


def profile_table(model: ClusterModel) -> pd.DataFrame:
    rows = []
    for cluster in model.clusters:
        row = {"Klaster": cluster.id, "Label": cluster.label, "Urgensi": cluster.urgency, "Jumlah UKO": cluster.size}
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


def write_report(path: Path, model: ClusterModel, rows: pd.DataFrame, scenario: pd.Series) -> None:
    """Writes the clustering report as Markdown."""
    k = len(model.clusters)
    chosen = next(row for row in model.k_selection if row["k"] == k)
    scores = agreement(scenario.reindex(rows.index), rows["cluster_id"])
    detected = detection(model, scenario, rows)
    for column in ("Terdeteksi lewat klaster", "Terdeteksi lewat skor UKO"):
        detected[column] = detected[column].map(lambda v: percent(v, 0))
    table = crosstab(scenario.reindex(rows.index), rows["cluster_id"]).reset_index()

    lines = [
        "# Evaluasi Anomaly Clustering UKO",
        "",
        f"Dibuat oleh `scripts/run_clustering.py` (model `{model.version}`) untuk posisi **{model.as_of}**: "
        f"{len(rows)} UKO dikelompokkan ke **{k} klaster** (silhouette {number(chosen['silhouette'], 3)}). "
        "Regional Office tidak ikut karena bukan UKO.",
        "",
        "## Metode",
        "",
        "Hybrid **rules + K-Means**:",
        "",
        "1. **Fitur.** Satu nilai per metrik per UKO, dihitung dari seri harian EWS (`scripts/ews/series.py`).",
        f"2. **Skor anomali (rules).** Robust z terhadap semua UKO: (nilai − median) / (MAD × 1,4826), hanya ke arah "
        f"buruk, dipotong ke 0–{number(SCORE_CAP, 0)}. Skor ≥ {number(ANOMALY_WARNING, 0)} = anomali (warning), "
        f"≥ {number(ANOMALY_CRITICAL, 0)} = critical, sama dengan level 1σ / 2σ rule `history` di EWS. Metrik yang "
        "tidak berlaku (Kantor Kas tanpa kredit, kantor yang buka < 1 tahun untuk fitur tahunan) diberi skor 0.",
        f"3. **Clustering.** K-Means pada vektor skor; k dipilih dari {K_RANGE.start}–{K_RANGE.stop - 1} dengan "
        "silhouette tertinggi. Klaster diurutkan dari yang paling ringan (0) ke yang paling berat.",
        "4. **Label (rules).** Klaster dinamai dari maksimal 3 metrik dengan skor rata-rata ≥ 1 "
        "(mis. \"CIR tinggi, BOPO tinggi\"); tanpa metrik seperti itu namanya \"Normal\". Urgensi klaster = level "
        "skor rata-rata tertingginya.",
        "",
        "Skenario di `meta/uko_profile.csv` hanya dipakai untuk evaluasi di bawah, tidak pernah menjadi input.",
        "",
        markdown_table(method_table()),
        "",
        "## Pemilihan jumlah klaster",
        "",
        markdown_table(k_table(model, k)),
        "",
        "## Profil klaster",
        "",
        "Skor rata-rata (robust z ke arah buruk) per metrik:",
        "",
        markdown_table(profile_table(model)),
        "",
        "Median nilai metrik anggota klaster (rasio dalam %, DPK / Kredit / CKPN = perubahan log year-over-year):",
        "",
        markdown_table(median_table(model)),
        "",
        "Sebaran tipe kantor per klaster:",
        "",
        markdown_table(office_type_table(rows)),
        "",
        "## Evaluasi terhadap skenario",
        "",
        f"Adjusted Rand index **{number(scores['ari'], 3)}**, NMI **{number(scores['nmi'], 3)}**. Nilai ini wajar "
        "di bawah 1: skenario `pemulihan` sudah pulih di akhir data, `korporat_volatil` adalah volatilitas harian "
        "yang tidak diukur oleh fitur level, dan sebagian kantor berskenario mendapat parameter acak yang ringan. "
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
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")
