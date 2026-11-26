import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ForecastsService } from './forecasts.service.js';

const forecast = {
  ukoCode: '1001',
  series: 'dpk',
  date: '2026-11-01',
  value: 105,
  lower: 100,
  upper: 110,
  model: 'chronos',
};

function setup(rows: unknown[] = []) {
  const tx = {
    forecast: {
      deleteMany: vi.fn(),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ingestFingerprint: { upsert: vi.fn(), deleteMany: vi.fn() },
  };
  const prisma = {
    uko: { findMany: vi.fn().mockResolvedValue([{ id: 7n, code: '1001' }]) },
    forecast: { findMany: vi.fn().mockResolvedValue(rows) },
    $transaction: (run: (client: typeof tx) => unknown) => run(tx),
  };
  const service = new ForecastsService(prisma as unknown as PrismaService);
  return { service, prisma, tx };
}

describe('ForecastsService.ingest', () => {
  it('clears stored forecasts only on a reset batch', async () => {
    const { service, tx } = setup();
    const dto = { asOf: '2026-10-31', reset: false, forecasts: [forecast] };

    await service.ingest(dto);
    expect(tx.forecast.deleteMany).not.toHaveBeenCalled();

    await service.ingest({ ...dto, reset: true });
    expect(tx.forecast.deleteMany).toHaveBeenCalledOnce();
  });

  it('forgets the input hash on reset and records it with the last batch', async () => {
    const { service, tx } = setup();
    const hash = 'a'.repeat(64);
    const dto = { asOf: '2026-10-31', forecasts: [forecast] };

    await service.ingest({ ...dto, reset: true });
    expect(tx.ingestFingerprint.deleteMany).toHaveBeenCalledWith({
      where: { job: 'forecasts' },
    });
    expect(tx.ingestFingerprint.upsert).not.toHaveBeenCalled();

    await service.ingest({ ...dto, reset: false, inputHash: hash });
    expect(tx.ingestFingerprint.upsert).toHaveBeenCalledWith({
      where: { job: 'forecasts' },
      update: { inputHash: hash },
      create: { job: 'forecasts', inputHash: hash },
    });
  });

  it('leaves the input hash alone on a middle batch', async () => {
    const { service, tx } = setup();
    await service.ingest({
      asOf: '2026-10-31',
      reset: false,
      forecasts: [forecast],
    });
    expect(tx.ingestFingerprint.deleteMany).not.toHaveBeenCalled();
    expect(tx.ingestFingerprint.upsert).not.toHaveBeenCalled();
  });

  it('stores forecasts under the UKO id with real dates', async () => {
    const { service, tx } = setup();
    const result = await service.ingest({
      asOf: '2026-10-31',
      reset: false,
      forecasts: [forecast],
    });
    expect(result).toEqual({ stored: 1 });
    const [stored] = tx.forecast.createMany.mock.calls[0][0].data;
    expect(stored.ukoId).toBe(7n);
    expect(stored.targetDate).toEqual(new Date('2026-11-01'));
    expect(stored.asOf).toEqual(new Date('2026-10-31'));
    expect(stored).not.toHaveProperty('ukoCode');
  });

  it('rejects an unknown UKO and stores nothing', async () => {
    const { service, tx } = setup();
    await expect(
      service.ingest({
        asOf: '2026-10-31',
        reset: true,
        forecasts: [forecast, { ...forecast, ukoCode: '9999' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.forecast.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects a value outside its own range', async () => {
    const { service, tx } = setup();
    await expect(
      service.ingest({
        asOf: '2026-10-31',
        reset: false,
        forecasts: [{ ...forecast, value: 120 }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.forecast.createMany).not.toHaveBeenCalled();
  });
});

describe('ForecastsService.forUko', () => {
  it('returns one plain forecast per series', async () => {
    const { service, prisma } = setup([
      {
        series: 'dpk',
        targetDate: new Date('2026-11-01'),
        value: new Prisma.Decimal('105.5'),
        lower: new Prisma.Decimal('100'),
        upper: new Prisma.Decimal('110'),
        model: 'chronos',
      },
    ]);
    const result = await service.forUko('1001');
    expect(prisma.forecast.findMany.mock.calls[0][0].where).toEqual({
      uko: { code: '1001' },
    });
    expect(result).toEqual({
      dpk: {
        date: '2026-11-01',
        value: 105.5,
        lower: 100,
        upper: 110,
        model: 'chronos',
      },
    });
  });
});
