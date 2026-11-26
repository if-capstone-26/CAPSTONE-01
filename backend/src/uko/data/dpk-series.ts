import {
  Kpi,
  Period,
  Trend,
  TrendPoint,
  UkoPeriodSlice,
  Unit,
} from '../uko.types.js';
import { DailyValue } from './ml-csv.js';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];
const WEEK_DAYS = 7;

export interface SeriesWindow {
  days: DailyValue[];
  baseline: DailyValue | undefined;
  rangeLabel: string;
  compareLabel: string;
  density: 'harian' | 'bulanan';
}

function monthLabel(date: string): string {
  return MONTHS[Number(date.slice(5, 7)) - 1];
}

function dayLabel(date: string): string {
  return `${Number(date.slice(8, 10))} ${monthLabel(date)}`;
}

const MOM_MONTHS = 6;
const YOY_MONTHS = 13;

function lastOfEachMonth(days: DailyValue[]): DailyValue[] {
  const byMonth = new Map<string, DailyValue>();
  for (const day of days) byMonth.set(day.date.slice(0, 7), day);
  return [...byMonth.values()];
}

function toMonthly(days: DailyValue[]): DailyValue[] {
  return lastOfEachMonth(days).map(({ date, value }) => ({
    date: date.slice(0, 7),
    value,
  }));
}

function isMonthEnd(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate() === day;
}

function monthRangeLabel(months: DailyValue[]): string {
  const first = months[0].date;
  const last = months[months.length - 1].date;
  const firstYear = first.slice(0, 4);
  const lastYear = last.slice(0, 4);
  const start =
    firstYear === lastYear
      ? monthLabel(first)
      : `${monthLabel(first)} ${firstYear}`;
  return `${start} – ${monthLabel(last)} ${lastYear}`;
}

/** Month-end positions of the last six closed months, compared with the month before. */
function momWindow(days: DailyValue[]): SeriesWindow {
  const latest = days[days.length - 1].date;
  const closed = isMonthEnd(latest)
    ? days
    : days.filter((day) => day.date < `${latest.slice(0, 7)}-01`);
  const months = toMonthly(closed.length ? closed : days);
  const shown = months.slice(-MOM_MONTHS);
  return {
    days: shown,
    baseline: months.at(-2),
    rangeLabel: monthRangeLabel(shown),
    compareLabel: 'vs akhir bulan sebelumnya',
    density: 'bulanan',
  };
}

/** Thirteen month-end positions, comparing the latest with the same month a year earlier. */
function yoyWindow(days: DailyValue[]): SeriesWindow {
  const latest = days[days.length - 1].date;
  const months = toMonthly(days);
  const shown = months.slice(-YOY_MONTHS);
  const sameMonth = `${Number(latest.slice(0, 4)) - 1}${latest.slice(4, 7)}`;
  return {
    days: shown,
    baseline: months.find((month) => month.date === sameMonth),
    rangeLabel: monthRangeLabel(shown),
    compareLabel: 'vs bulan yang sama tahun lalu',
    density: 'bulanan',
  };
}

/** Picks the days shown and the comparison point for a period id. */
export function windowFor(periodId: string, days: DailyValue[]): SeriesWindow {
  const latest = days[days.length - 1];
  const month = latest.date.slice(0, 7);
  const year = latest.date.slice(0, 4);

  if (periodId === 'mom') return momWindow(days);
  if (periodId === 'yoy') return yoyWindow(days);
  if (periodId === 'ytd') {
    const inYear = days.filter((day) => day.date.startsWith(year));
    return {
      days: toMonthly(inYear),
      baseline: days.filter((day) => day.date < `${year}-01-01`).at(-1),
      rangeLabel: `Jan – ${monthLabel(latest.date)} ${year}`,
      compareLabel: 'vs akhir tahun lalu',
      density: 'bulanan',
    };
  }
  if (periodId === 'mtd') {
    const inMonth = days.filter((day) => day.date.startsWith(month));
    return {
      days: inMonth,
      baseline: days.filter((day) => day.date < `${month}-01`).at(-1),
      rangeLabel: `${dayLabel(inMonth[0].date)} – ${dayLabel(latest.date)}`,
      compareLabel: 'vs bulan lalu',
      density: 'harian',
    };
  }
  const recent = days.slice(-WEEK_DAYS);
  return {
    days: recent,
    baseline: days.at(-2),
    rangeLabel: `${dayLabel(recent[0].date)} – ${dayLabel(latest.date)}`,
    compareLabel: 'vs kemarin',
    density: 'harian',
  };
}

function toPoints(days: DailyValue[]): TrendPoint[] {
  return days.map(({ date, value }) => ({ date, value, anomaly: false }));
}

/** Builds a trend from window days; the target defaults to none. */
export function toTrend(
  title: string,
  days: DailyValue[],
  unit: Unit = 'rupiah',
  target: number | null = null,
): Trend {
  return { title, unit, target, points: toPoints(days) };
}

/** Percentage change rounded to one decimal; 0 when the office had no balance yet. */
export function percentChange(current: number, baseline?: number): number {
  if (!baseline) return 0;
  return Math.round((current / baseline - 1) * 1000) / 10;
}

function toDpkKpi(window: SeriesWindow): Kpi {
  const current = window.days[window.days.length - 1].value;
  return {
    id: 'dpk',
    label: 'DPK',
    value: current,
    unit: 'rupiah',
    change: percentChange(current, window.baseline?.value),
    changeUnit: 'percent',
    higherIsBetter: true,
  };
}

/** Adds real DPK figures and the period labels to one period slice. */
export function applyDpk(
  slice: UkoPeriodSlice,
  total: DailyValue[],
  categories: { id: string; label: string; days: DailyValue[] }[],
): UkoPeriodSlice {
  const window = windowFor(slice.period.active, total);
  const period: Period = {
    ...slice.period,
    rangeLabel: window.rangeLabel,
    compareLabel: window.compareLabel,
  };
  return {
    ...slice,
    period,
    kpis: [...slice.kpis.filter((kpi) => kpi.id !== 'dpk'), toDpkKpi(window)],
    trends: {
      ...slice.trends,
      dpk: toTrend(`Pergerakan DPK ${window.density}`, window.days),
    },
    dpkBreakdown: Object.fromEntries(
      categories.map(({ id, label, days }) => [
        id,
        toTrend(
          `Pergerakan DPK ${label}`,
          windowFor(slice.period.active, days).days,
        ),
      ]),
    ),
  };
}
