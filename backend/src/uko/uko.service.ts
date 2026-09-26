import { Injectable, NotFoundException } from '@nestjs/common';
import { UkoRepository } from './repositories/uko.repository.js';
import { UkoDetail, UkoSummary } from './uko.types.js';

@Injectable()
export class UkoService {
  constructor(private readonly ukoRepository: UkoRepository) {}

  /** Returns summaries of every UKO unit. */
  async findAll(): Promise<UkoSummary[]> {
    return this.ukoRepository.findAll();
  }

  /**
   * Returns a UKO detail by code for the given period, throwing 404 if the code
   * does not exist. An unknown or omitted period falls back to the UKO's default.
   */
  async findByCode(code: string, period?: string): Promise<UkoDetail> {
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
