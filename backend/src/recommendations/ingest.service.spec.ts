import { PrismaService } from '../prisma/prisma.service.js';
import { IngestService } from './ingest.service.js';
import { RULES_MODEL_VERSION } from './recommendations.constants.js';
import { RunWriterService } from './run-writer.service.js';

const SIGNATURE = 'a'.repeat(64);

function setup({
  users = [] as unknown[],
  runs = [] as unknown[],
  receiver = null as unknown,
} = {}) {
  const prisma = {
    user: {
      findMany: vi.fn().mockResolvedValue(users),
      findFirst: vi.fn().mockResolvedValue(receiver),
    },
    summaryRun: { findMany: vi.fn().mockResolvedValue(runs) },
    clusterTemplate: { findMany: vi.fn().mockResolvedValue([]) },
    recommendation: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const writer = { createRun: vi.fn().mockResolvedValue(9n) };
  const service = new IngestService(
    prisma as unknown as PrismaService,
    writer as unknown as RunWriterService,
  );
  return { service, prisma, writer };
}

describe('IngestService.currentSignatures', () => {
  it('lists every UKO with a receiving user, with nulls before its first run', async () => {
    const { service } = setup({
      users: [
        { id: 3n, uko: { code: '1001' } },
        { id: 4n, uko: { code: '1002' } },
      ],
      runs: [
        {
          userId: 3n,
          inputSignature: SIGNATURE,
          periodEnd: new Date('2026-10-31'),
        },
      ],
    });
    await expect(service.currentSignatures()).resolves.toEqual([
      { ukoCode: '1001', inputSignature: SIGNATURE, periodEnd: '2026-10-31' },
      { ukoCode: '1002', inputSignature: null, periodEnd: null },
    ]);
  });

  it('reads the run of the user that ingest assigns, the lowest id per UKO', async () => {
    const { service, prisma } = setup({
      users: [
        { id: 3n, uko: { code: '1001' } },
        { id: 8n, uko: { code: '1001' } },
      ],
    });
    await service.currentSignatures();
    const query = prisma.summaryRun.findMany.mock.calls[0][0];
    expect(query.where.userId).toEqual({ in: [3n] });
  });

  it('reads the run the UKO is shown: the newest completed ML run, never a rule-based one', async () => {
    const { service, prisma } = setup({
      users: [{ id: 3n, uko: { code: '1001' } }],
    });
    await service.currentSignatures();
    const query = prisma.summaryRun.findMany.mock.calls[0][0];
    expect(query.where.status).toBe('completed');
    expect(query.where.OR).toContainEqual({
      modelVersion: { not: RULES_MODEL_VERSION },
    });
    expect(query.distinct).toEqual(['userId']);
    expect(query.orderBy).toEqual([
      { userId: 'asc' },
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });
});

describe('IngestService.ingestRun', () => {
  const dto = {
    ukoCode: '1001',
    periodStart: '2026-10-01',
    periodEnd: '2026-10-31',
    clusters: [
      { label: 'CoF tinggi', recommendations: [{ title: 'T', body: 'B' }] },
    ],
  };
  const receiver = {
    id: 3n,
    areaId: 1n,
    regionId: 1n,
    isActive: true,
    role: 'operational',
  };

  it('stores the input signature with the run', async () => {
    const { service, writer } = setup({ receiver });
    await service.ingestRun({ ...dto, inputSignature: SIGNATURE });
    expect(writer.createRun.mock.calls[0][0].inputSignature).toBe(SIGNATURE);
  });

  it('stores no signature when the run carries none', async () => {
    const { service, writer } = setup({ receiver });
    await service.ingestRun(dto);
    expect(writer.createRun.mock.calls[0][0].inputSignature).toBeNull();
  });
});
