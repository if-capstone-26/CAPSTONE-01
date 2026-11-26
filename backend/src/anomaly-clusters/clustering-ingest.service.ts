import { BadRequestException, Injectable } from '@nestjs/common';
import { recordFingerprint } from '../ingest-fingerprints/fingerprints.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ClusterDefinition } from './anomaly-clusters.types.js';
import { IngestClustersDto } from './dto/ingest-clusters.dto.js';
import { ingestErrors } from './ingest-check.js';

@Injectable()
export class ClusteringIngestService {
  constructor(private readonly prisma: PrismaService) {}

  /** Stores one clustering run and its input hash (forgotten when the run has none); reads use the latest run. */
  async ingest(
    dto: IngestClustersDto,
  ): Promise<{ runId: string; stored: number }> {
    const errors = ingestErrors(dto);
    if (errors.length) throw new BadRequestException(errors);

    const ids = await this.ukoIds(dto.assignments.map((a) => a.ukoCode));
    const clusters: ClusterDefinition[] = dto.clusters.map(
      ({ id, label, urgency, anomalies, centroid, median }) => ({
        id,
        label,
        urgency,
        anomalies,
        centroid,
        median,
      }),
    );

    return this.prisma.$transaction(async (tx) => {
      const run = await tx.clusteringRun.create({
        data: {
          modelVersion: dto.modelVersion,
          asOf: new Date(dto.asOf),
          k: dto.k,
          metrics: dto.metrics,
          clusters: clusters as unknown as object[],
        },
        select: { id: true },
      });
      const { count } = await tx.clusterAssignment.createMany({
        data: dto.assignments.map(({ ukoCode, ...assignment }) => ({
          ...assignment,
          runId: run.id,
          ukoId: ids.get(ukoCode)!,
        })),
      });
      await recordFingerprint(tx, 'clusters', dto.inputHash);
      return { runId: run.id.toString(), stored: count };
    });
  }

  /** Maps UKO codes to ids, rejecting the batch when any code is unknown. */
  private async ukoIds(codes: string[]): Promise<Map<string, bigint>> {
    const ukos = await this.prisma.uko.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true },
    });
    const ids = new Map(ukos.map((uko) => [uko.code, uko.id]));
    const unknown = codes.filter((code) => !ids.has(code));
    if (unknown.length) {
      throw new BadRequestException(`Unknown UKO codes: ${unknown.join(', ')}`);
    }
    return ids;
  }
}
