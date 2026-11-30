"""LLM summary parameters, the metric catalogue of the LLM input, and the allowed output values."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROMPT_VERSION = "p4"  # p4: playbook actions as candidates (kandidat_tindakan)
DEFAULT_OLLAMA_URL = "http://localhost:11434"
DEFAULT_OLLAMA_MODEL = "qwen2.5:7b-instruct"
OLLAMA_TIMEOUT_SECONDS = 300
TEMPERATURE = 0.2
SEED = 42
CONTEXT_TOKENS = 8192

MAX_ATTEMPTS = 3  # LLM calls per UKO before falling back to the template
MAX_RECOMMENDATIONS = 3  # the backend shows ITEMS_PER_CLUSTER = 3 per cluster
MAX_CANDIDATES = 8  # playbook actions shown to the model per UKO (`kandidat_tindakan`), most relevant first
MAX_SUMMARY_CHARS = 320
MAX_INSIGHT_CHARS = 240
MAX_TITLE_CHARS = 160  # backend limit is 255

# Windows, in calendar days.
FLOW_DAYS = 30  # ratios and CKPN are computed over the trailing 30 days ending on each date
ALERT_RECENT_DAYS = 30  # EWS alerts still active, or last seen within this window, go into the input

# Below these absolute changes a metric's trend is "stable": 0.1 pp for ratios, 1% for amounts.
STABLE_RATIO_CHANGE = 0.001
STABLE_AMOUNT_CHANGE = 0.01

URGENCIES = ("info", "warning", "critical")
TRENDS = ("improving", "stable", "worsening")
GROUPS = ("dpk", "loan", "ratio")
DIRECTIONS = ("higher_is_better", "lower_is_better")

# Same 1σ / 2σ levels as the clustering anomaly score and the EWS `history` rule.
SCORE_WARNING = 1.0
SCORE_CRITICAL = 2.0

# Base score of a recommendation for the backend ranking (seeded catalogue uses 2–5): priority 1 -> 5.
TOP_BASE_SCORE = 5


@dataclass(frozen=True)
class LlmMetric:
    key: str  # key in the LLM input / output
    label: str
    group: str
    higher_is_better: bool
    unit: str  # "ratio" (changes in percentage points) or "rupiah" (changes in percent)
    lending_only: bool = False
    cluster_code: str | None = None  # anomaly score from the clustering model
    ews_codes: tuple[str, ...] = ()  # EWS metric codes whose alerts belong to this metric
    ceiling_warning: float | None = None  # EWS ceilings (ews/config.py), for ratios
    ceiling_critical: float | None = None

    @property
    def direction(self) -> str:
        return DIRECTIONS[0] if self.higher_is_better else DIRECTIONS[1]


METRICS = (
    LlmMetric("dpk", "DPK", "dpk", True, "rupiah", cluster_code="dpk", ews_codes=("dpk", "dpk_nws")),
    LlmMetric("kredit", "Kredit", "loan", True, "rupiah", lending_only=True, cluster_code="kredit",
              ews_codes=("kredit",)),
    LlmMetric("npl_ratio", "NPL", "loan", False, "ratio", lending_only=True, ews_codes=("npl",),
              ceiling_warning=0.035, ceiling_critical=0.05),
    LlmMetric("kol2_ratio", "Kol-2", "loan", False, "ratio", lending_only=True, ews_codes=("kol2",),
              ceiling_warning=0.065),
    LlmMetric("ckpn", "Beban CKPN", "loan", False, "rupiah", lending_only=True, cluster_code="ckpn",
              ews_codes=("ckpn",)),
    LlmMetric("cof", "CoF", "ratio", False, "ratio", cluster_code="cof", ews_codes=("cof",),
              ceiling_warning=0.035),
    LlmMetric("coc", "CoC", "ratio", False, "ratio", lending_only=True, cluster_code="coc", ews_codes=("coc",),
              ceiling_warning=0.035),
    LlmMetric("cir", "CIR", "ratio", False, "ratio", cluster_code="cir", ews_codes=("cir",), ceiling_warning=0.55),
    LlmMetric("bopo", "BOPO", "ratio", False, "ratio", cluster_code="bopo"),
)
METRIC_BY_KEY = {m.key: m for m in METRICS}

# Operational playbook (#108): the actions the recommendations come from, and the public sources behind them.
ML_ROOT = Path(__file__).resolve().parents[2]
PLAYBOOK_PATH = ML_ROOT / "playbook" / "actions.yaml"
MANIFEST_PATH = ML_ROOT / "corpus" / "manifest.csv"

# A standard action per metric (`contoh_tindakan`): the fallback when no playbook action fits the UKO.
ACTIONS = {
    "dpk": "Jalankan program akuisisi dan retensi dana, prioritaskan nasabah dengan saldo turun.",
    "kredit": "Percepat pipeline penyaluran kredit dan tinjau pelunasan dipercepat.",
    "npl_ratio": "Percepat penagihan dan restrukturisasi debitur bermasalah.",
    "kol2_ratio": "Pantau debitur Kol-2 secara mingguan agar tidak turun menjadi NPL.",
    "ckpn": "Tinjau kualitas portofolio yang memicu kenaikan beban CKPN.",
    "cof": "Geser komposisi dana ke tabungan dan giro (CASA) untuk menekan CoF.",
    "coc": "Perketat analisis kredit baru dan tindak lanjuti debitur dengan CKPN tinggi.",
    "cir": "Tinjau beban non-bunga dan tingkatkan pendapatan bunga bersih.",
    "bopo": "Kendalikan beban operasional dan dorong pendapatan operasional.",
}
METRIC_BY_EWS_CODE = {code: m for m in METRICS for code in m.ews_codes}


@dataclass(frozen=True)
class OllamaSettings:
    url: str
    model: str
    timeout: int = OLLAMA_TIMEOUT_SECONDS  # seconds per request; a CPU-only host (CI runner) needs more

    @classmethod
    def from_env(cls) -> "OllamaSettings":
        """OLLAMA_URL, OLLAMA_MODEL and OLLAMA_TIMEOUT_SECONDS from the environment (see .env.example), with local
        defaults."""
        return cls(
            url=os.environ.get("OLLAMA_URL") or DEFAULT_OLLAMA_URL,
            model=os.environ.get("OLLAMA_MODEL") or DEFAULT_OLLAMA_MODEL,
            timeout=int(os.environ.get("OLLAMA_TIMEOUT_SECONDS") or OLLAMA_TIMEOUT_SECONDS),
        )


def max_urgency(levels) -> str:
    """The most severe of the given urgencies (info when empty)."""
    return max(levels, key=URGENCIES.index, default=URGENCIES[0])
