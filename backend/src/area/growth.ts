import { PERIOD_OPTIONS } from '../uko/data/periods.js';
import { PeriodPositions, Positions } from '../uko/uko.types.js';

/** Change per period id; percent for amounts, percentage points for KOL2/NPL, null when unknown. */
export type Growth = Record<string, number | null>;

type AmountMetric = 'dpkIws' | 'dpkNws' | 'totalOs';
type RiskMetric = 'kol2' | 'npl';

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function total(list: Positions[], metric: AmountMetric): number | null {
  if (!list.length || list.some((item) => item[metric] == null)) return null;
  return list.reduce((sum, item) => sum + item[metric]!, 0);
}

/** KOL2 or NPL over a group, weighted by each office's Total OS. */
function weighted(list: Positions[], metric: RiskMetric): number | null {
  const os = total(list, 'totalOs');
  if (!os || list.some((item) => item[metric] == null)) return null;
  return (
    list.reduce((sum, item) => sum + item[metric]! * item.totalOs!, 0) / os
  );
}

function perPeriod(
  offices: PeriodPositions[],
  change: (current: Positions[], baseline: Positions[]) => number | null,
): Growth {
  return Object.fromEntries(
    PERIOD_OPTIONS.map(({ id }) => {
      const pairs = offices.map((office) => office[id]);
      if (!pairs.length || pairs.some((pair) => !pair)) return [id, null];
      return [
        id,
        change(
          pairs.map((pair) => pair.current),
          pairs.map((pair) => pair.baseline),
        ),
      ];
    }),
  );
}

/** Percent change of a summed balance over a group of offices. */
export function amountGrowth(
  offices: PeriodPositions[],
  metric: AmountMetric,
): Growth {
  return perPeriod(offices, (current, baseline) => {
    const now = total(current, metric);
    const before = total(baseline, metric);
    return now == null || !before ? null : round((now / before - 1) * 100, 1);
  });
}

/** Percentage-point change of an OS-weighted KOL2 or NPL over a group of offices. */
export function riskGrowth(
  offices: PeriodPositions[],
  metric: RiskMetric,
): Growth {
  return perPeriod(offices, (current, baseline) => {
    const now = weighted(current, metric);
    const before = weighted(baseline, metric);
    return now == null || before == null ? null : round(now - before, 2);
  });
}
