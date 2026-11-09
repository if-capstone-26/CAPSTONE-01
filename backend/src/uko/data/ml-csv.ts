import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REGIONAL_OFFICE = 'REGIONAL OFFICE';
const DEFAULT_DATA_DIR = '../ml/data';
const DATE_COLUMN = /^\d{4}-\d{2}-\d{2}$/;

export interface MlOffice {
  code: string;
  name: string;
  area: string;
  region: string;
}

export interface DailyValue {
  date: string;
  value: number;
}

/** Resolves the ml/data folder from configuration, defaulting to the repository layout. */
export function resolveMlDataDir(configured?: string): string {
  return resolve(configured || DEFAULT_DATA_DIR);
}

/** Splits one CSV line, honouring double-quoted fields. */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') {
      field += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      fields.push(field);
      field = '';
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields;
}

/** Reads a CSV file under ml/data as objects keyed by column name. */
export function readCsv(
  dir: string,
  relative: string,
): Record<string, string>[] {
  const lines = readFileSync(join(dir, relative), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  const [header, ...rows] = lines.map(parseCsvLine);
  return rows.map((row) =>
    Object.fromEntries(header.map((column, index) => [column, row[index]])),
  );
}

/** Lists the UKO from the office profile; Regional Offices are not UKO. */
export function readOffices(dir: string): MlOffice[] {
  return readCsv(dir, 'meta/uko_profile.csv')
    .filter((row) => row['TIPE KANTOR'] !== REGIONAL_OFFICE)
    .map((row) => ({
      code: row['Kode uker'],
      name: row['NAMA_UKER'],
      area: row['NAMA AREA'],
      region: row['Region Lengkap'],
    }));
}

function toDays(row: Record<string, string>): DailyValue[] {
  return Object.keys(row)
    .filter((column) => DATE_COLUMN.test(column))
    .sort()
    .map((date) => ({ date, value: Number(row[date]) }));
}

/** Reads a wide daily table as a date-ordered series per office code. */
export function readDailySeries(
  dir: string,
  relative: string,
): Map<string, DailyValue[]> {
  const series = new Map<string, DailyValue[]>();
  for (const row of readCsv(dir, relative)) {
    series.set(row['Kode uker'], toDays(row));
  }
  return series;
}

/** Reads a long daily table with one row per office and indicator; missing values become NaN. */
export function readIndicatorSeries(
  dir: string,
  relative: string,
  indicatorColumn: string,
): Map<string, Map<string, DailyValue[]>> {
  const series = new Map<string, Map<string, DailyValue[]>>();
  for (const row of readCsv(dir, relative)) {
    const code = row['Kode uker'];
    if (!series.has(code)) series.set(code, new Map());
    series.get(code)!.set(row[indicatorColumn], toDays(row));
  }
  return series;
}
