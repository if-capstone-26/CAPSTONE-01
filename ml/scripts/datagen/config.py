"""Static configuration for the dummy banking dataset generator.

Changing any value here changes the generated CSVs; regenerate and commit them together.
"""

from __future__ import annotations

SEED = 42
START_DATE = "2025-01-01"
END_DATE = "2026-10-31"

# Written explicitly so output is byte-identical on every OS.
CSV_LINE_TERMINATOR = "\n"
CSV_NA_REP = "NaN"  # ratios that do not apply (no loans, no deposits, office not open yet)

DATE_COL = "TANGGAL"
VALUE_COL = "NILAI"
OFFICE_KEY = "Kode uker"
PROFILE_TABLE = "meta/uko_profile.csv"
AREA_COL = "NAMA AREA"

# Synthetic monthly RKAP targets per area (lookup table, not daily): see datagen/rkap.py.
RKAP_TABLE = "rkap/rkap_area_bulanan.csv"
# The same targets split over the offices of each area by their share of the base balance.
RKAP_UKO_TABLE = "rkap/rkap_uko_bulanan.csv"
RKAP_METRICS = ("DPK IWS", "DPK NWS", "TOTAL OS")
RKAP_INDICATOR_COL = "INDIKATOR"
RKAP_MONTH_COL = "BULAN"
RKAP_TARGET_COL = "TARGET"
# Tables without a date per row; every other table is daily, long and key-only.
LOOKUP_TABLES = (PROFILE_TABLE, RKAP_TABLE, RKAP_UKO_TABLE)

DAYS_PER_YEAR = 365
BUSINESS_DAYS_PER_YEAR = 250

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

# 2 regions x 4 areas (sprint review 2 Nov). Each area has KC_PER_AREA branches (KC) with their sub-offices.
REGIONS = [
    ("Region 1 (Sumatera Utara)", ["Area Medan 1", "Area Medan 2", "Area Deli", "Area Pematangsiantar"]),
    ("Region 2 (Sumatera Selatan)", ["Area Palembang 1", "Area Palembang 2", "Area Lampung", "Area Bengkulu"]),
]

FIRST_UKER_CODE = 1001
FIRST_RO_CODE = 9001
KC_PER_AREA = 2
KCP_PER_KC = 2
UNIT_PER_KC = 3
KK_PER_KC = 2

# Office types (TIPE KANTOR)
CABANG = "CABANG"
KCP = "KCP"
UNIT = "UNIT"
KANTOR_KAS = "KANTOR KAS"
# Holds the Medium loan segment, which is only booked at regional level (sprint review 26 Okt / 2 Nov).
REGIONAL_OFFICE = "REGIONAL OFFICE"
RO_AREA_LABEL = "-"

# Offices opened during the period: (office type, n-th office of that type, opening date). Zero before opening.
LATE_OPENINGS = [
    (UNIT, 5, "2025-04-14"),
    (UNIT, 29, "2025-09-01"),
    (KANTOR_KAS, 12, "2025-07-07"),
    (KANTOR_KAS, 25, "2026-02-02"),
]
