import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { UkoAccessService } from './uko-access.service.js';
import { UkoDetail, UkoSummary } from './uko.types.js';

@Injectable()
export class UkoService {
  constructor(
    private readonly ukoRepository: UkoRepository,
    private readonly ukoAccess: UkoAccessService,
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

    return {
      uko: record.uko,
      user: record.user,
      status: record.status,
      alerts: record.alerts,
      productGroups: record.productGroups,
      analysis: record.analysis,
      period: slice.period,
      kpis: slice.kpis,
      defaultTrend: slice.defaultTrend,
      trends: slice.trends,
    };
  }
}
