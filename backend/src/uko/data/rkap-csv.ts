import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './ml-csv.js';

export const RKAP_AREA_FILE = 'rkap/rkap_area_bulanan.csv';
export const RKAP_UKO_FILE = 'rkap/rkap_uko_bulanan.csv';

const METRICS = {
  'DPK IWS': 'dpkIws',
  'DPK NWS': 'dpkNws',
  'TOTAL OS': 'totalOs',
} as const;

export type TargetMetric = (typeof METRICS)[keyof typeof METRICS];
export type RkapTargets = Partial<Record<TargetMetric, number>>;
/** RKAP targets of one area or office keyed by month (YYYY-MM). */
export type RkapPlan = Map<string, RkapTargets>;

/** Reads a monthly RKAP table keyed by `keyColumn`; empty when ml/data does not have it. */
export function readRkapTable(
  dir: string,
  file: string,
  keyColumn: string,
): Map<string, RkapPlan> {
  const plans = new Map<string, RkapPlan>();
  if (!existsSync(join(dir, file))) return plans;
  for (const row of readCsv(dir, file)) {
    const metric = METRICS[row['INDIKATOR'] as keyof typeof METRICS];
    const target = Number(row['TARGET']);
    if (!metric || !Number.isFinite(target)) continue;
    const plan = plans.get(row[keyColumn]) ?? new Map<string, RkapTargets>();
    const month = plan.get(row['BULAN']) ?? {};
    month[metric] = target;
    plan.set(row['BULAN'], month);
    plans.set(row[keyColumn], plan);
  }
  return plans;
}
