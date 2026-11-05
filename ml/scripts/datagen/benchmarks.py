"""Official thresholds and BRI benchmarks for the financial ratios, used to calibrate and validate the data.

Regulatory thresholds come from Bank Indonesia / OJK; benchmarks are BRI's published FY2025 figures
(bank-wide, consolidated). Office-level ratios of healthy UKO should sit around these benchmarks; the
generator's other scenarios deviate from them on purpose.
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
        "SE BI 6/23/DPNP: <= 2% peringkat 1, 2-3% peringkat 2; POJK 15/2017: NPL neto > 5% = pengawasan intensif. "
        "BRI FY2025 3,07-3,29%; industri Des 2025 2,05%",
        "SE BI No. 6/23/DPNP (2004); POJK No. 15/POJK.03/2017; BRI Annual Report 2025; OJK (Des 2025)",
    ),
    RatioBenchmark(
        "KOL2", "Kol-2 (special mention)", (0.030, 0.065),
        "Tidak ada batas regulasi; BRI SML 1H25 5,15%, loan at risk 10-11%",
        "BRI 1H25 results; panduan manajemen BRI 2025",
    ),
    RatioBenchmark(
        "BOPO (%)", "BOPO", (0.65, 0.85),
        "SE BI 6/23/DPNP: <= 94% peringkat 1, > 97% peringkat 5; > 100% beban melebihi pendapatan. BRI FY2025 71,50%",
        "SE BI No. 6/23/DPNP (2004); BRI Annual Report 2025",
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

# Regulatory alarm levels used to label stressed offices.
NPL_INTENSIVE_SUPERVISION = 0.05  # POJK 15/POJK.03/2017 (NPL neto)
BOPO_RATING_1 = 0.94  # SE BI 6/23/DPNP
