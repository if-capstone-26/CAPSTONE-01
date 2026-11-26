import { BadRequestException, Injectable } from '@nestjs/common';
import { toDateOnly, toNumber } from '../common/serialize.js';
import {
  clearFingerprint,
  recordFingerprint,
} from '../ingest-fingerprints/fingerprints.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ForecastPoint } from '../uko/uko.types.js';
import { IngestForecastsDto } from './dto/ingest-forecasts.dto.js';

@Injectable()
export class ForecastsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Stores one batch of t+1 forecasts; a reset batch clears every forecast, the batch with the input hash completes the delivery. */
  async ingest(dto: IngestForecastsDto): Promise<{ stored: number }> {
    const invalid = dto.forecasts.some(
      ({ lower, value, upper }) => !(lower <= value && value <= upper),
    );
    if (invalid) {
      throw new BadRequestException(
        'Each forecast needs lower <= value <= upper',
      );
    }
    const codes = [...new Set(dto.forecasts.map((row) => row.ukoCode))];
    const ukos = await this.prisma.uko.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    const ids = new Map(ukos.map((uko) => [uko.code, uko.id]));
    const unknown = codes.filter((code) => !ids.has(code));
    if (unknown.length) {
      throw new BadRequestException(`Unknown UKO codes: ${unknown.join(', ')}`);
    }

    const asOf = new Date(dto.asOf);
    const { inputHash } = dto;
    const data = dto.forecasts.map(({ ukoCode, date, ...row }) => ({
      ...row,
      ukoId: ids.get(ukoCode)!,
      targetDate: new Date(date),
      asOf,
    }));
    return this.prisma.$transaction(async (tx) => {
      if (dto.reset) {
        await tx.forecast.deleteMany();
        await clearFingerprint(tx, 'forecasts');
      }
      const { count } = await tx.forecast.createMany({
        data,
        skipDuplicates: true,
      });
      if (inputHash) await recordFingerprint(tx, 'forecasts', inputHash);
      return { stored: count };
    });
  }

  /** Returns the stored t+1 forecast of each series for one UKO, keyed by series id. */
  async forUko(code: string): Promise<Record<string, ForecastPoint>> {
    const rows = await this.prisma.forecast.findMany({
      where: { uko: { code } },
    });
    return Object.fromEntries(
      rows.map((row) => [
        row.series,
        {
          date: toDateOnly(row.targetDate),
          value: toNumber(row.value),
          lower: toNumber(row.lower),
          upper: toNumber(row.upper),
          model: row.model,
        },
      ]),
    );
  }
}
