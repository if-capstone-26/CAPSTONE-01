"""Official thresholds and BRI benchmarks for the financial ratios, used to calibrate and validate the data.

Regulatory status (checked Nov 2026):
- Bank soundness rating today follows POJK 4/POJK.03/2016 and SEOJK 14/SEOJK.03/2017 (risk-based, RGEC).
  They name NPL and BOPO as parameters but rate them by supervisory judgement; the well-known numeric
  cut-offs (BOPO <= 94% = peringkat 1, ...) come from SE BI 6/23/DPNP (2004), which was revoked in 2011.
  We still quote those cut-offs as the customary market reference, labelled as such.
- POJK 15/POJK.03/2017 (NPL neto > 5% = pengawasan intensif) was revoked by POJK 5 Tahun 2024 (Pasal 139).
  POJK 5/2024 sets supervisory status from the composite rating, GWM and KPMM, and lists NPL gross and
  NPL net only as recovery-plan indicators (Pasal 31 ayat 5), without a fixed 5% trigger.
Benchmarks are BRI's published FY2025 figures (bank-wide, consolidated). Office-level ratios of healthy UKO
should sit around these benchmarks; the generator's other scenarios deviate from them on purpose.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class RatioBenchmark:
    key: str  # column used in validation
    name: str
    healthy: tuple[float, float]  # accepted range for the median healthy (`sehat`) UKO
    reference: str  # official threshold or published benchmark
    source: str


BENCHMARKS = [
    RatioBenchmark(
        "NPL", "NPL gross", (0.015, 0.035),
        "Penilaian kesehatan kini berbasis risiko tanpa batas angka (POJK 4/2016, SEOJK 14/2017); "
        "BRI FY2025 3,07-3,29%; industri Des 2025 2,05%",
        "POJK No. 4/POJK.03/2016; SEOJK No. 14/SEOJK.03/2017; BRI Annual Report 2025; OJK (Des 2025)",
    ),
    RatioBenchmark(
        "KOL2", "Kol-2 (special mention)", (0.030, 0.065),
        "Tidak ada batas regulasi; BRI SML 1H25 5,15%, loan at risk 10-11%",
        "BRI 1H25 results; panduan manajemen BRI 2025",
    ),
    RatioBenchmark(
        "BOPO (%)", "BOPO", (0.65, 0.85),
        "> 100% = beban melebihi pendapatan. Acuan pasar (matriks lama SE BI 6/23/DPNP, sudah dicabut): "
        "<= 94% peringkat 1. BRI FY2025 71,50%",
        "BRI Annual Report 2025; POJK No. 4/POJK.03/2016 (BOPO sebagai parameter rentabilitas)",
    ),
    RatioBenchmark(
        "COF (%)", "Cost of fund", (0.020, 0.035),
        "Tidak ada batas regulasi; BRI FY2025 2,87%",
        "BRI Annual Report 2025",
    ),
    RatioBenchmark(
        "COC (%)", "Cost of credit", (0.020, 0.035),
        "Tidak ada batas regulasi; BRI 9M25 3,3%, panduan 2026 2,9-3,2%",
        "BRI 9M25 results; BRI Q4 2025 earnings call",
    ),
    RatioBenchmark(
        "CIR (%)", "Cost to income ratio", (0.35, 0.55),
        "Tidak ada batas regulasi; BRI FY2025 38,92% (definisi BRI: opex / total pendapatan operasional). "
        "Definisi proyek (opex / NII, arahan mentor) memberi angka sedikit lebih tinggi",
        "BRI Annual Report 2025",
    ),
]

# Internal stress level for the `kredit_memburuk` scenario (NPL gross). Not a regulatory trigger: the former
# 5% NPL neto trigger of POJK 15/2017 was revoked by POJK 5/2024.
NPL_STRESS_LEVEL = 0.05

# Plausible range of any office-day ratio, stressed scenarios included (decimal fractions). Anything outside
# points to an accounting artefact (lumpy postings, tiny YTD denominators) rather than a business story.
RATIO_PLAUSIBLE_RANGE = {
    "COF (%)": (0.0, 0.06),
    "COC (%)": (-0.05, 0.17),  # negative = net CKPN release while a recovering office's NPL falls
    "CIR (%)": (0.0, 1.50),
    "BOPO (%)": (0.25, 2.00),
}
