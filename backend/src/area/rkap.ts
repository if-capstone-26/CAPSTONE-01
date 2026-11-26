import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveMlDataDir } from '../uko/data/ml-csv.js';
import {
  RKAP_AREA_FILE,
  RkapPlan,
  RkapTargets,
  readRkapTable,
} from '../uko/data/rkap-csv.js';

export const RKAP_FILE = RKAP_AREA_FILE;
export type { TargetMetric } from '../uko/data/rkap-csv.js';
export type AreaTargets = RkapTargets;
/** One area's RKAP targets keyed by month (YYYY-MM). */
export type AreaPlan = RkapPlan;

/** Reads the monthly RKAP targets per area name; empty when ml/data has no RKAP table. */
export function readRkapPlans(dir: string): Map<string, AreaPlan> {
  return readRkapTable(dir, RKAP_FILE, 'NAMA AREA');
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
