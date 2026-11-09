import { PeriodOption, UkoPeriodSlice } from '../uko.types.js';

export const PERIOD_OPTIONS: PeriodOption[] = [
  { id: '7d', label: '7 hari' },
  { id: 'mtd', label: 'Bulan berjalan' },
  { id: 'ytd', label: 'Tahun berjalan' },
];

export const DEFAULT_PERIOD = '7d';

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
