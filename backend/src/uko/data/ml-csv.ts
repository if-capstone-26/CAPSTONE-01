import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REGIONAL_OFFICE = 'REGIONAL OFFICE';
const DEFAULT_DATA_DIR = '../ml/data';
const OFFICE_COLUMN = 'Kode uker';
const KEY_SEPARATOR = '\u0000';
export const DATE_COLUMN = 'TANGGAL';
export const VALUE_COLUMN = 'NILAI';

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
  if (!line.includes('"')) return line.split(',');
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

/** Reads a CSV file under ml/data as rows of fields, the header first. */
function readRows(dir: string, relative: string): string[][] {
  return readFileSync(join(dir, relative), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map(parseCsvLine);
}

/** Reads a CSV file under ml/data as objects keyed by column name. */
export function readCsv(
  dir: string,
  relative: string,
): Record<string, string>[] {
  const [header, ...rows] = readRows(dir, relative);
  return rows.map((row) =>
    Object.fromEntries(header.map((column, index) => [column, row[index]])),
  );
}

/** Lists the UKO from the office profile; Regional Offices are not UKO. */
export function readOffices(dir: string): MlOffice[] {
  return readCsv(dir, 'meta/uko_profile.csv')
    .filter((row) => row['TIPE KANTOR'] !== REGIONAL_OFFICE)
    .map((row) => ({
      code: row[OFFICE_COLUMN],
      name: row['NAMA_UKER'],
      area: row['NAMA AREA'],
      region: row['Region Lengkap'],
    }));
}

/** Position of a column in the header; fails loudly when the CSV is not in the long layout. */
function columnIndex(header: string[], column: string, relative: string) {
  const index = header.indexOf(column);
  if (index < 0) throw new Error(`${relative} has no ${column} column`);
  return index;
}

/** Orders daily values by their YYYY-MM-DD date. */
function byDate(a: DailyValue, b: DailyValue): number {
  return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
}

/** Groups a long daily table (one row per series and TANGGAL) into date-ordered series keyed by the key columns. */
function readLongSeries(
  dir: string,
  relative: string,
  keyColumns: string[],
): Map<string, DailyValue[]> {
  const [header, ...rows] = readRows(dir, relative);
  const keys = keyColumns.map((column) =>
    columnIndex(header, column, relative),
  );
  const date = columnIndex(header, DATE_COLUMN, relative);
  const value = columnIndex(header, VALUE_COLUMN, relative);
  const series = new Map<string, DailyValue[]>();
  for (const row of rows) {
    const key = keys.map((index) => row[index]).join(KEY_SEPARATOR);
    let days = series.get(key);
    if (!days) {
      days = [];
      series.set(key, days);
    }
    days.push({ date: row[date], value: Number(row[value]) });
  }
  for (const days of series.values()) days.sort(byDate);
  return series;
}

/** Reads a long daily table as a date-ordered series per office code; missing values become NaN. */
export function readDailySeries(
  dir: string,
  relative: string,
): Map<string, DailyValue[]> {
  return readLongSeries(dir, relative, [OFFICE_COLUMN]);
}

/** Reads a long daily table with one row per office, indicator and day; missing values become NaN. */
export function readIndicatorSeries(
  dir: string,
  relative: string,
  indicatorColumn: string,
): Map<string, Map<string, DailyValue[]>> {
  const series = new Map<string, Map<string, DailyValue[]>>();
  const flat = readLongSeries(dir, relative, [OFFICE_COLUMN, indicatorColumn]);
  for (const [key, days] of flat) {
    const [code, indicator] = key.split(KEY_SEPARATOR);
    if (!series.has(code)) series.set(code, new Map());
    series.get(code)!.set(indicator, days);
  }
  return series;
}
