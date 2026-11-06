import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DPK_CATEGORIES, DPK_TOTAL_FILE } from '../data/dpk-breakdown.js';

const FIRST_DAY = Date.UTC(2025, 11, 1);
const LAST_DAY = Date.UTC(2026, 2, 15);
const DAY_MS = 86_400_000;
const OFFICES = ['1001', '1002', '9001'];
const CATEGORY_DIVISOR = 2;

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

function wideTable(divisor: number): string {
  const dates = fixtureDates();
  const rows = OFFICES.map((office) =>
    [
      office,
      'x',
      ...dates.map((_, day) => fixtureBalance(office, day) / divisor),
    ].join(','),
  );
  return [['Kode uker', 'NAMA_UKER', ...dates].join(','), ...rows].join('\n');
}

/** Writes a miniature ml/data folder with two UKO and one Regional Office. */
export function writeMlFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ml-data-'));
  mkdirSync(join(dir, 'meta'));
  mkdirSync(join(dir, 'dpk'));
  writeFileSync(
    join(dir, 'meta/uko_profile.csv'),
    [
      'Kode uker,NAMA_UKER,TIPE KANTOR,NAMA AREA,Region Lengkap,DESKRIPSI_SKENARIO',
      '1001,KC Satu,CABANG,Area Satu,"Region 1 (Satu, Dua)","Tabungan, giro"',
      '1002,Unit Dua,UNIT,Area Dua,"Region 1 (Satu, Dua)",Sehat',
      '9001,Regional Office,REGIONAL OFFICE,-,"Region 1 (Satu, Dua)",Sehat',
    ].join('\n'),
  );
  writeFileSync(join(dir, DPK_TOTAL_FILE), wideTable(1));
  for (const { file } of DPK_CATEGORIES) {
    writeFileSync(join(dir, file), wideTable(CATEGORY_DIVISOR));
  }
  return dir;
}
