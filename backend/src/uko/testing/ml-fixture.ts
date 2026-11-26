import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DPK_CATEGORIES, DPK_TOTAL_FILE } from '../data/dpk-breakdown.js';
import { DATE_COLUMN, VALUE_COLUMN } from '../data/ml-csv.js';
import {
  CKPN_FILE,
  LOAN_SEGMENTS,
  RATIO_FILE,
  RATIO_INDICATOR_COLUMN,
  RATIOS,
  RISK_METRICS,
} from '../data/portfolio-files.js';
import { RKAP_UKO_FILE } from '../data/rkap-csv.js';

/** RKAP targets of office 1001 for March 2026, the fixture's data month; 1002 has none. */
export const FIXTURE_TARGETS = {
  'DPK IWS': 5_000,
  'DPK NWS': 3_000,
  'TOTAL OS': 4_000,
};

const FIRST_DAY = Date.UTC(2025, 11, 1);
const LAST_DAY = Date.UTC(2026, 2, 15);
const DAY_MS = 86_400_000;
const OFFICES = ['1001', '1002', '9001'];
const CATEGORY_DIVISOR = 2;
const LENDING_OFFICES = new Set(['1001']);
const RISK_DIVISORS: Record<string, number> = { kol2: 50, npl: 100 };
const CKPN_DIVISOR = 1000;

/** Lists the fixture's dates, 2025-12-01 to 2026-03-15. */
export function fixtureDates(): string[] {
  const dates: string[] = [];
  for (let time = FIRST_DAY; time <= LAST_DAY; time += DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
}

/** Balance of an office on the nth day: rises by 1 juta a day from 100 juta per office number. */
export function fixtureBalance(office: string, day: number): number {
  return (Number(office) % 10) * 100_000_000 + day * 1_000_000;
}

/** Total OS of an office on the nth day; only office 1001 lends. */
export function fixtureLoan(office: string, day: number): number {
  return LENDING_OFFICES.has(office) ? fixtureBalance(office, day) : 0;
}

/** Ratio value of an office on the nth day as a fraction; COC is missing everywhere. */
export function fixtureRatio(indicator: string, day: number): number {
  return indicator === 'COC (%)' ? Number.NaN : 0.03 + day * 0.0001;
}

/** One key-only long row per office and day: Kode uker, TANGGAL, NILAI. */
function dailyTable(value: (office: string, day: number) => number): string {
  const dates = fixtureDates();
  const rows = OFFICES.flatMap((office) =>
    dates.map((date, day) => [office, date, value(office, day)].join(',')),
  );
  const header = ['Kode uker', DATE_COLUMN, VALUE_COLUMN];
  return [header.join(','), ...rows].join('\n');
}

/** One key-only long row per office, ratio indicator and day. */
function ratioTable(): string {
  const dates = fixtureDates();
  const rows = OFFICES.flatMap((office) =>
    RATIOS.flatMap(({ indicator }) =>
      dates.map((date, day) =>
        [office, indicator, date, fixtureRatio(indicator, day)].join(','),
      ),
    ),
  );
  const header = [
    'Kode uker',
    RATIO_INDICATOR_COLUMN,
    DATE_COLUMN,
    VALUE_COLUMN,
  ];
  return [header.join(','), ...rows].join('\n');
}

/** Writes a miniature ml/data folder with two UKO and one Regional Office. */
export function writeMlFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ml-data-'));
  for (const folder of ['meta', 'dpk', 'loan', 'finance', 'ratio', 'rkap']) {
    mkdirSync(join(dir, folder));
  }
  writeFileSync(
    join(dir, 'meta/uko_profile.csv'),
    [
      'Kode uker,NAMA_UKER,TIPE KANTOR,Kode Cabang,NAMA_CABANG,NAMA AREA,Region Lengkap,Status,DESKRIPSI_SKENARIO',
      '1001,KC Satu,CABANG,1001,KC Satu,Area Satu,"Region 1 (Satu, Dua)",Buka,"Tabungan, giro"',
      '1002,Unit Dua,UNIT,1001,KC Satu,Area Dua,"Region 1 (Satu, Dua)",Buka,Sehat',
      '9001,Regional Office,REGIONAL OFFICE,9001,Regional Office,-,"Region 1 (Satu, Dua)",Buka,Sehat',
    ].join('\n'),
  );
  writeFileSync(join(dir, DPK_TOTAL_FILE), dailyTable(fixtureBalance));
  for (const { file } of DPK_CATEGORIES) {
    writeFileSync(
      join(dir, file),
      dailyTable(
        (office, day) => fixtureBalance(office, day) / CATEGORY_DIVISOR,
      ),
    );
  }
  for (const { file } of LOAN_SEGMENTS) {
    writeFileSync(join(dir, file), dailyTable(fixtureLoan));
  }
  for (const { id, file } of RISK_METRICS) {
    writeFileSync(
      join(dir, file),
      dailyTable((office, day) => fixtureLoan(office, day) / RISK_DIVISORS[id]),
    );
  }
  writeFileSync(
    join(dir, CKPN_FILE),
    dailyTable((office, day) => fixtureLoan(office, day) / CKPN_DIVISOR),
  );
  writeFileSync(join(dir, RATIO_FILE), ratioTable());
  writeFileSync(
    join(dir, RKAP_UKO_FILE),
    [
      'Kode uker,INDIKATOR,BULAN,TARGET',
      ...Object.entries(FIXTURE_TARGETS).map(
        ([metric, target]) => `1001,${metric},2026-03,${target}`,
      ),
      '1001,DPK IWS,2026-02,1',
    ].join('\n'),
  );
  return dir;
}
