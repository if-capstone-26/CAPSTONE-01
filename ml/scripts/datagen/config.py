"""Static configuration for the dummy banking dataset generator.

Changing any value here changes the generated CSVs; regenerate and commit them together.
"""

from __future__ import annotations

SEED = 42
START_DATE = "2026-01-01"
END_DATE = "2026-10-31"

# Written explicitly so output is byte-identical on every OS.
CSV_LINE_TERMINATOR = "\n"

META_COLS = [
    "Kode uker",
    "NAMA_UKER",
    "TIPE KANTOR",
    "Kode Cabang",
    "NAMA_CABANG",
    "NAMA AREA",
    "Region Lengkap",
    "Status",
]

# Region -> areas. Each area gets KC_PER_AREA branches (KC), each with its own sub-offices.
REGIONS = [
    ("Region 1 (Sumatera Utara)", ["Area Medan 1", "Area Medan 2", "Area Deli"]),
    ("Region 2 (Sumatera Selatan)", ["Area Palembang 1", "Area Palembang 2", "Area Lampung"]),
]

FIRST_UKER_CODE = 1001
KC_PER_AREA = 2
KCP_PER_KC = 2
UNIT_PER_KC = 3
KK_PER_KC = 2

# Office types (TIPE KANTOR)
CABANG = "CABANG"
KCP = "KCP"
UNIT = "UNIT"
KANTOR_KAS = "KANTOR KAS"

# Risk profiles
SEHAT = "Sehat"
AGAK_RAWAN = "Agak Rawan"
BERMASALAH = "Bermasalah"
