import { Kpi, Ratio, Trend, UkoPeriodSlice } from '../uko.types.js';
import { percentChange, toTrend, windowFor } from './dpk-series.js';
import { DailyValue } from './ml-csv.js';

interface Labelled {
  id: string;
  label: string;
  days: DailyValue[];
}

export interface RiskSeries extends Labelled {
  max: number;
}

/** Loan, risk, CKPN and ratio series for one office; loans are absent for offices without lending. */
export interface OfficePortfolio {
  loans?: {
    segments: Labelled[];
    risks: RiskSeries[];
    ckpn: DailyValue[];
  };
  ratios: Labelled[];
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Divides two aligned daily series as a percentage; 0 where the denominator is 0. */
export function shareSeries(
  part: DailyValue[],
  whole: DailyValue[],
): DailyValue[] {
  return whole.map(({ date, value }, index) => ({
    date,
    value: value ? (part[index].value / value) * 100 : 0,
  }));
}

/** Whether an office has any outstanding loan on record. */
export function hasLending(total: DailyValue[] | undefined): boolean {
  return Boolean(total?.some((day) => day.value > 0));
}

function latest(days: DailyValue[]): number {
  return days[days.length - 1].value;
}

function sameDayLastYear(days: DailyValue[]): DailyValue | undefined {
  const last = days[days.length - 1].date;
  const target = `${Number(last.slice(0, 4)) - 1}${last.slice(4)}`;
  return days.filter((day) => day.date <= target).at(-1);
}

function osKpi(periodId: string, total: DailyValue[]): Kpi {
  const window = windowFor(periodId, total);
  const value = latest(window.days);
  return {
    id: 'kredit',
    label: 'Total OS',
    value,
    unit: 'rupiah',
    change: percentChange(value, window.baseline?.value),
    changeUnit: 'percent',
    higherIsBetter: true,
  };
}

function riskKpi(periodId: string, risk: RiskSeries): Kpi {
  const window = windowFor(periodId, risk.days);
  const value = latest(window.days);
  return {
    id: risk.id,
    label: risk.label,
    value,
    unit: 'percent',
    change: window.baseline ? round(value - window.baseline.value, 2) : 0,
    changeUnit: 'pp',
    higherIsBetter: false,
    targetMax: risk.max,
  };
}

function ckpnKpi(ckpn: DailyValue[]): Kpi {
  const value = latest(ckpn);
  return {
    id: 'ckpn',
    label: 'CKPN',
    value,
    unit: 'rupiah',
    change: value - (sameDayLastYear(ckpn)?.value ?? value),
    changeUnit: 'rupiah',
    higherIsBetter: false,
  };
}

function toRatio(periodId: string, { id, label, days }: Labelled): Ratio {
  const window = windowFor(periodId, days);
  const current = latest(window.days);
  const baseline = window.baseline?.value;
  if (!Number.isFinite(current))
    return { id, label, value: null, change: null };
  return {
    id,
    label,
    value: round(current * 100, 4),
    change:
      baseline != null && Number.isFinite(baseline)
        ? round((current - baseline) * 100, 4)
        : null,
  };
}

function loanTrends(
  periodId: string,
  loans: NonNullable<OfficePortfolio['loans']>,
): Record<string, Trend> {
  const total = loans.segments.find((segment) => segment.id === 'total')!;
  const trends: Record<string, Trend> = {
    kredit: toTrend(
      'Pergerakan Total OS',
      windowFor(periodId, total.days).days,
    ),
    ckpn: toTrend('Pergerakan CKPN', windowFor(periodId, loans.ckpn).days),
  };
  for (const risk of loans.risks) {
    trends[risk.id] = toTrend(
      `Pergerakan rasio ${risk.label}`,
      windowFor(periodId, risk.days).days,
      'percent',
      risk.max,
    );
  }
  return trends;
}

/** Overlays real loan, risk, CKPN and ratio figures on one period slice. */
export function applyPortfolio(
  slice: UkoPeriodSlice,
  portfolio: OfficePortfolio,
): UkoPeriodSlice {
  const periodId = slice.period.active;
  const { loans } = portfolio;
  const ratios = portfolio.ratios.map((ratio) => toRatio(periodId, ratio));
  if (!loans) return { ...slice, loanBreakdown: {}, ratios };

  const total = loans.segments.find((segment) => segment.id === 'total')!;
  return {
    ...slice,
    kpis: [
      ...slice.kpis,
      osKpi(periodId, total.days),
      ...loans.risks.map((risk) => riskKpi(periodId, risk)),
      ckpnKpi(loans.ckpn),
    ],
    trends: { ...slice.trends, ...loanTrends(periodId, loans) },
    loanBreakdown: Object.fromEntries(
      loans.segments.map(({ id, label, days }) => [
        id,
        toTrend(`Pergerakan OS ${label}`, windowFor(periodId, days).days),
      ]),
    ),
    ratios,
  };
}
