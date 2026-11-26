import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ClusteringIngestService } from './clustering-ingest.service.js';
import { IngestClustersDto } from './dto/ingest-clusters.dto.js';
import { ingestErrors } from './ingest-check.js';

const metrics = ['cir', 'dpk'];

function payload(): IngestClustersDto {
  return {
    modelVersion: 'anomaly-kmeans-v2',
    asOf: '2026-10-31',
    k: 2,
    metrics,
    clusters: [
      {
        id: 0,
        label: 'Normal',
        urgency: 'info',
        anomalies: [],
        centroid: { cir: 0.1, dpk: 0.2 },
        median: { cir: 0.5, dpk: null },
      },
      {
        id: 1,
        label: 'CIR tinggi',
        urgency: 'critical',
        anomalies: ['cir'],
        centroid: { cir: 3, dpk: 0 },
        median: { cir: 0.9, dpk: 0.01 },
      },
    ],
    assignments: [
      {
        ukoCode: '1001',
        clusterId: 1,
        officeType: 'CABANG',
        urgency: 'critical',
        anomalies: ['cir'],
        distance: 0.4,
        values: { cir: 0.9, dpk: null },
        scores: { cir: 3.2, dpk: 0 },
      },
    ],
  };
}

describe('ingestErrors', () => {
  it('accepts a consistent payload', () => {
    expect(ingestErrors(payload())).toEqual([]);
  });

  it('rejects an assignment to an unknown cluster', () => {
    const dto = payload();
    dto.assignments[0].clusterId = 9;
    expect(ingestErrors(dto)).toEqual(['UKO 1001 is in unknown cluster 9']);
  });

  it('rejects missing, unknown and non-numeric metrics', () => {
    const dto = payload();
    dto.assignments[0].scores = { cir: Number.NaN, kredit: 1 };
    expect(ingestErrors(dto)).toEqual([
      'UKO 1001 scores misses metrics: dpk',
      'UKO 1001 scores has unknown metrics: kredit',
      'UKO 1001 scores has invalid numbers: cir',
    ]);
  });

  it('allows null values but not null scores or centroids', () => {
    const dto = payload();
    dto.clusters[0].centroid = { cir: null, dpk: 0 } as never;
    expect(ingestErrors(dto)).toEqual([
      'Cluster 0 centroid has invalid numbers: cir',
    ]);
  });

  it('rejects unknown anomaly codes and duplicates', () => {
    const dto = payload();
    dto.clusters[1].anomalies = ['npl'];
    dto.assignments.push(structuredClone(dto.assignments[0]));
    expect(ingestErrors(dto)).toEqual([
      'Duplicate UKO codes: 1001',
      'Cluster 1 has unknown anomalies: npl',
    ]);
  });
});

function setup(knownCodes = ['1001']) {
  const tx = {
    clusteringRun: { create: vi.fn().mockResolvedValue({ id: 5n }) },
    clusterAssignment: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ingestFingerprint: { upsert: vi.fn(), deleteMany: vi.fn() },
  };
  const prisma = {
    uko: {
      findMany: vi
        .fn()
        .mockResolvedValue(
          knownCodes.map((code, i) => ({ id: BigInt(i + 7), code })),
        ),
    },
    $transaction: (run: (client: typeof tx) => unknown) => run(tx),
  };
  const service = new ClusteringIngestService(
    prisma as unknown as PrismaService,
  );
  return { service, tx };
}

describe('ClusteringIngestService.ingest', () => {
  it('stores the run and its assignments keyed by UKO id', async () => {
    const { service, tx } = setup();

    await expect(service.ingest(payload())).resolves.toEqual({
      runId: '5',
      stored: 1,
    });
    expect(tx.clusteringRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          modelVersion: 'anomaly-kmeans-v2',
          asOf: new Date('2026-10-31'),
          metrics,
        }),
      }),
    );
    const [{ data }] = tx.clusterAssignment.createMany.mock.calls[0];
    expect(data).toEqual([
      expect.objectContaining({ runId: 5n, ukoId: 7n, clusterId: 1 }),
    ]);
    expect(data[0]).not.toHaveProperty('ukoCode');
  });

  it('records the input hash of the run', async () => {
    const { service, tx } = setup();
    const hash = 'b'.repeat(64);
    const dto = payload();
    dto.inputHash = hash;
    await service.ingest(dto);
    expect(tx.ingestFingerprint.upsert).toHaveBeenCalledWith({
      where: { job: 'clusters' },
      update: { inputHash: hash },
      create: { job: 'clusters', inputHash: hash },
    });
  });

  it('forgets the input hash when a run comes without one', async () => {
    const { service, tx } = setup();
    await service.ingest(payload());
    expect(tx.ingestFingerprint.deleteMany).toHaveBeenCalledWith({
      where: { job: 'clusters' },
    });
    expect(tx.ingestFingerprint.upsert).not.toHaveBeenCalled();
  });

  it('rejects unknown UKO codes without writing', async () => {
    const { service, tx } = setup([]);
    await expect(service.ingest(payload())).rejects.toThrow(
      'Unknown UKO codes: 1001',
    );
    expect(tx.clusteringRun.create).not.toHaveBeenCalled();
  });

  it('rejects an inconsistent payload with 400', async () => {
    const { service } = setup();
    const dto = payload();
    dto.assignments[0].clusterId = 9;
    await expect(service.ingest(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
