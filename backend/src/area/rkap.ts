import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readCsv, resolveMlDataDir } from '../uko/data/ml-csv.js';

export const RKAP_FILE = 'rkap/rkap_area_bulanan.csv';

const METRICS = {
  'DPK IWS': 'dpkIws',
  'DPK NWS': 'dpkNws',
  'TOTAL OS': 'totalOs',
} as const;

export type TargetMetric = (typeof METRICS)[keyof typeof METRICS];
export type AreaTargets = Partial<Record<TargetMetric, number>>;
/** One area's RKAP targets keyed by month (YYYY-MM). */
export type AreaPlan = Map<string, AreaTargets>;

/** Reads the monthly RKAP targets per area name; empty when ml/data has no RKAP table. */
export function readRkapPlans(dir: string): Map<string, AreaPlan> {
  const plans = new Map<string, AreaPlan>();
  if (!existsSync(join(dir, RKAP_FILE))) return plans;
  for (const row of readCsv(dir, RKAP_FILE)) {
    const metric = METRICS[row['INDIKATOR'] as keyof typeof METRICS];
    const target = Number(row['TARGET']);
    if (!metric || !Number.isFinite(target)) continue;
    const plan = plans.get(row['NAMA AREA']) ?? new Map<string, AreaTargets>();
    const month = plan.get(row['BULAN']) ?? {};
    month[metric] = target;
    plan.set(row['BULAN'], month);
    plans.set(row['NAMA AREA'], plan);
  }
  return plans;
}

@Injectable()
export class RkapService {
  private plans?: Map<string, AreaPlan>;

  constructor(private readonly config: ConfigService) {}

  /** Returns the RKAP plan of one area by its ml/data name; empty when it has none. */
  planFor(areaName: string): AreaPlan {
    this.plans ??= readRkapPlans(
      resolveMlDataDir(this.config.get<string>('ML_DATA_DIR')),
    );
    return this.plans.get(areaName) ?? new Map();
  }
}
