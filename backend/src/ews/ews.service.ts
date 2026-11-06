import { BadRequestException, Injectable } from '@nestjs/common';
import { toDateOnly } from '../common/serialize.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Alert, UkoStatus } from '../uko/uko.types.js';
import { IngestEwsDto } from './dto/ingest-ews.dto.js';

const DAY_MS = 86_400_000;
const DPK_METRIC = 'dpk';
const BAND_RULE = 'band';

export interface UkoEwsView {
  alerts: Alert[];
  anomalyDates: Set<string>;
}

/** Summarises active alerts into the status shown beside the UKO name. */
export function toStatus(alerts: Alert[]): UkoStatus {
  const activeAlerts = alerts.filter((a) => a.severity !== 'info').length;
  if (alerts.some((a) => a.severity === 'critical')) {
    return { level: 'critical', label: 'Perlu tindakan', activeAlerts };
  }
  if (activeAlerts) {
    return { level: 'warning', label: 'Perlu perhatian', activeAlerts };
  }
  return { level: 'info', label: 'Normal', activeAlerts };
}

function datesBetween(start: Date, end: Date): string[] {
  const dates: string[] = [];
  for (let time = start.getTime(); time <= end.getTime(); time += DAY_MS) {
    dates.push(toDateOnly(new Date(time)));
  }
  return dates;
}

@Injectable()
export class EwsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Stores one batch of alerts from the ML job; a reset batch first clears every stored alert. */
  async ingest(dto: IngestEwsDto): Promise<{ stored: number }> {
    const codes = [...new Set(dto.alerts.map((alert) => alert.ukoCode))];
    const ukos = await this.prisma.uko.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    const ids = new Map(ukos.map((uko) => [uko.code, uko.id]));
    const unknown = codes.filter((code) => !ids.has(code));
    if (unknown.length) {
      throw new BadRequestException(`Unknown UKO codes: ${unknown.join(', ')}`);
    }

    const data = dto.alerts.map(
      ({ ukoCode, detectedOn, lastSeenOn, ...alert }) => ({
        ...alert,
        ukoId: ids.get(ukoCode)!,
        detectedOn: new Date(detectedOn),
        lastSeenOn: new Date(lastSeenOn),
      }),
    );
    return this.prisma.$transaction(async (tx) => {
      if (dto.reset) await tx.ewsAlert.deleteMany();
      const { count } = await tx.ewsAlert.createMany({ data });
      return { stored: count };
    });
  }

  /** Returns the alerts true on the latest run, plus every DPK day outside the band for the chart. */
  async forUko(code: string): Promise<UkoEwsView> {
    const rows = await this.prisma.ewsAlert.findMany({
      where: {
        uko: { code },
        OR: [
          { isActive: true },
          { metric: DPK_METRIC, rule: BAND_RULE },
        ],
      },
      orderBy: { detectedOn: 'desc' },
    });

    const alerts: Alert[] = [];
    const anomalyDates = new Set<string>();
    for (const row of rows) {
      if (row.metric === DPK_METRIC && row.rule === BAND_RULE) {
        datesBetween(row.detectedOn, row.lastSeenOn).forEach((date) =>
          anomalyDates.add(date),
        );
      }
      if (row.isActive) {
        alerts.push({
          id: `${row.metric}-${row.rule}-${toDateOnly(row.detectedOn)}`,
          severity: row.severity,
          title: row.title,
          description: row.description,
        });
      }
    }
    return { alerts, anomalyDates };
  }
}
