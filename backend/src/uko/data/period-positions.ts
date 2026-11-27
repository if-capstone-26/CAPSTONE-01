import { PeriodPositions, Positions } from '../uko.types.js';
import { windowFor } from './dpk-series.js';
import { DailyValue } from './ml-csv.js';
import { PERIOD_OPTIONS } from './periods.js';

type Metric = keyof Positions;

/** Daily series of one office per comparison metric; KOL2 and NPL are shares of Total OS. */
export type PositionSeries = Partial<Record<Metric, DailyValue[]>>;

const METRICS: Metric[] = ['dpkIws', 'dpkNws', 'totalOs', 'kol2', 'npl'];

/** Adds daily series together date by date. */
export function sumSeries(series: DailyValue[][]): DailyValue[] {
  const totals = new Map<string, number>();
  for (const days of series) {
    for (const { date, value } of days) {
      totals.set(date, (totals.get(date) ?? 0) + value);
    }
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

function finite(value: number | undefined): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

/** Each period's latest figures and the figures at its comparison point. */
export function toPeriodPositions(series: PositionSeries): PeriodPositions {
  return Object.fromEntries(
    PERIOD_OPTIONS.map(({ id }) => {
      const current = {} as Positions;
      const baseline = {} as Positions;
      for (const metric of METRICS) {
        const days = series[metric];
        const window = days?.length ? windowFor(id, days) : null;
        current[metric] = finite(window?.days.at(-1)?.value);
        baseline[metric] = finite(window?.baseline?.value);
      }
      return [id, { current, baseline }];
    }),
  );
}
