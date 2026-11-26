import { PeriodOption, UkoPeriodSlice } from '../uko.types.js';

export const PERIOD_OPTIONS: PeriodOption[] = [
  { id: 'dtd', label: 'DtD' },
  { id: 'mtd', label: 'MtD' },
  { id: 'mom', label: 'MoM' },
  { id: 'ytd', label: 'YtD' },
  { id: 'yoy', label: 'YoY' },
];

export const DEFAULT_PERIOD = 'dtd';

/** An empty slice for one period, filled in by the DPK and portfolio overlays. */
export function emptySlice(periodId: string): UkoPeriodSlice {
  return {
    period: {
      active: periodId,
      options: PERIOD_OPTIONS,
      rangeLabel: '',
      compareLabel: '',
    },
    kpis: [],
    trends: {},
  };
}
