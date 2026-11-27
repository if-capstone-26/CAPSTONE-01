import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types.js';
import { EwsService, toStatus } from '../ews/ews.service.js';
import { ForecastsService } from '../forecasts/forecasts.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { UkoAccessService } from './uko-access.service.js';
import { Trend, UkoDetail, UkoSummary, UkoTargets } from './uko.types.js';

const NO_TARGETS: UkoTargets = { dpkIws: null, dpkNws: null, totalOs: null };

/** Marks DPK points outside the band; monthly points match any day of that month. */
function markDpkAnomalies(
  trends: Record<string, Trend>,
  dates: Set<string>,
): Record<string, Trend> {
  const days = [...dates];
  return {
    ...trends,
    dpk: {
      ...trends.dpk,
      points: trends.dpk.points.map((point) => ({
        ...point,
        anomaly: days.some((date) => date.startsWith(point.date)),
      })),
    },
  };
}

@Injectable()
export class UkoService {
  constructor(
    private readonly ukoRepository: UkoRepository,
    private readonly ukoAccess: UkoAccessService,
    private readonly ews: EwsService,
    private readonly forecasts: ForecastsService,
  ) {}

  /** Returns summaries of the UKO units within the user's jurisdiction. */
  async findAll(user: AuthUser): Promise<UkoSummary[]> {
    const [summaries, codes] = await Promise.all([
      this.ukoRepository.findAll(),
      this.ukoAccess.accessibleCodes(user),
    ]);
    return summaries.filter((summary) => codes.has(summary.code));
  }

  /**
   * Returns a UKO detail by code for the given period, throwing 403 outside the user's
   * jurisdiction and 404 if the code does not exist. An unknown or omitted period falls
   * back to the UKO's default.
   */
  async findByCode(
    user: AuthUser,
    code: string,
    period?: string,
  ): Promise<UkoDetail> {
    await this.ukoAccess.assertCanAccess(user, code);
    const record = await this.ukoRepository.findByCode(code);
    if (!record) {
      throw new NotFoundException(`UKO with code "${code}" not found`);
    }

    const periodId =
      period && record.periods[period] ? period : record.defaultPeriod;
    const slice = record.periods[periodId];
    const [{ alerts, anomalyDates }, forecasts] = await Promise.all([
      this.ews.forUko(record.uko.code),
      this.forecasts.forUko(record.uko.code),
    ]);

    return {
      uko: record.uko,
      status: toStatus(alerts),
      alerts,
      period: slice.period,
      kpis: slice.kpis,
      trends: markDpkAnomalies(slice.trends, anomalyDates),
      dpkBreakdown: slice.dpkBreakdown ?? {},
      loanBreakdown: slice.loanBreakdown ?? {},
      ratios: slice.ratios ?? [],
      forecasts,
      targets: record.targets ?? NO_TARGETS,
      positions: record.positions ?? {},
    };
  }
}
