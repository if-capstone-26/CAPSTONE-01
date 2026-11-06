import {
  Kpi,
  Period,
  Trend,
  TrendPoint,
  UkoPeriodSlice,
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

interface DpkWindow {
  days: DailyValue[];
  baseline: DailyValue | undefined;
  rangeLabel: string;
  compareLabel: string;
  title: string;
}

function monthLabel(date: string): string {
  return MONTHS[Number(date.slice(5, 7)) - 1];
}

function dayLabel(date: string): string {
  return `${Number(date.slice(8, 10))} ${monthLabel(date)}`;
}

function lastOfEachMonth(days: DailyValue[]): DailyValue[] {
  const byMonth = new Map<string, DailyValue>();
  for (const day of days) byMonth.set(day.date.slice(0, 7), day);
  return [...byMonth.values()];
}

/** Picks the days shown and the comparison point for a period id. */
function windowFor(periodId: string, days: DailyValue[]): DpkWindow {
  const latest = days[days.length - 1];
  const month = latest.date.slice(0, 7);
  const year = latest.date.slice(0, 4);

  if (periodId === 'ytd') {
    const inYear = days.filter((day) => day.date.startsWith(year));
    return {
      days: lastOfEachMonth(inYear).map(({ date, value }) => ({
        date: date.slice(0, 7),
        value,
      })),
      baseline: days.filter((day) => day.date < `${year}-01-01`).at(-1),
      rangeLabel: `Jan – ${monthLabel(latest.date)} ${year}`,
      compareLabel: 'vs akhir tahun lalu',
      title: 'Pergerakan DPK bulanan',
    };
  }
  if (periodId === 'mtd') {
    const inMonth = days.filter((day) => day.date.startsWith(month));
    return {
      days: inMonth,
      baseline: days.filter((day) => day.date < `${month}-01`).at(-1),
      rangeLabel: `${dayLabel(inMonth[0].date)} – ${dayLabel(latest.date)}`,
      compareLabel: 'vs bulan lalu',
      title: 'Pergerakan DPK harian',
    };
  }
  const recent = days.slice(-WEEK_DAYS);
  return {
    days: recent,
    baseline: days.at(-(WEEK_DAYS + 1)),
    rangeLabel: `${dayLabel(recent[0].date)} – ${dayLabel(latest.date)}`,
    compareLabel: 'vs 7 hari sebelumnya',
    title: 'Pergerakan DPK harian',
  };
}

function toPoints(days: DailyValue[]): TrendPoint[] {
  return days.map(({ date, value }) => ({ date, value, anomaly: false }));
}

function toTrend(title: string, days: DailyValue[]): Trend {
  return { title, unit: 'rupiah', target: null, points: toPoints(days) };
}

/** Percentage change rounded to one decimal; 0 when the office had no balance yet. */
export function percentChange(current: number, baseline?: number): number {
  if (!baseline) return 0;
  return Math.round((current / baseline - 1) * 1000) / 10;
}

function toDpkKpi(window: DpkWindow): Kpi {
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

/** Overlays real DPK figures on one period slice; other metrics are left untouched. */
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
    kpis: slice.kpis.map((kpi) => (kpi.id === 'dpk' ? toDpkKpi(window) : kpi)),
    trends: { ...slice.trends, dpk: toTrend(window.title, window.days) },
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
