import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { IngestEwsAlertDto, IngestEwsDto } from './dto/ingest-ews.dto.js';
import { UkoStatus } from '../uko/uko.types.js';
import { EwsService, toStatus } from './ews.service.js';

const date = (value: string) => new Date(value);

const row = (overrides: Record<string, unknown>) => ({
  metric: 'dpk',
  rule: 'drift',
  severity: 'warning',
  title: 'judul',
  description: 'keterangan',
  detectedOn: date('2026-10-20'),
  lastSeenOn: date('2026-10-30'),
  isActive: false,
  ...overrides,
});

const alert = {
  ukoCode: '1001',
  metric: 'dpk',
  rule: 'band',
  severity: 'critical',
  detectedOn: '2026-10-29',
  lastSeenOn: '2026-10-29',
  isActive: false,
  title: 'judul',
  description: 'keterangan',
  value: 1,
} as IngestEwsDto['alerts'][number];

function setup(rows: unknown[] = []) {
  const tx = {
    ewsAlert: {
      deleteMany: vi.fn(),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    uko: { findMany: vi.fn().mockResolvedValue([{ id: 7n, code: '1001' }]) },
    ewsAlert: { findMany: vi.fn().mockResolvedValue(rows) },
    $transaction: (run: (client: typeof tx) => unknown) => run(tx),
  };
  const service = new EwsService(prisma as unknown as PrismaService);
  return { service, prisma, tx };
}

describe('EwsService.ingest', () => {
  it('clears stored alerts only on a reset batch', async () => {
    const { service, tx } = setup();
    const dto = { asOf: '2026-10-30', reset: false, alerts: [alert] };

    await service.ingest(dto);
    expect(tx.ewsAlert.deleteMany).not.toHaveBeenCalled();

    await service.ingest({ ...dto, reset: true });
    expect(tx.ewsAlert.deleteMany).toHaveBeenCalledOnce();
  });

  it('stores alerts under the UKO id with real dates', async () => {
    const { service, tx } = setup();
    const result = await service.ingest({
      asOf: '2026-10-30',
      reset: false,
      alerts: [alert],
    });
    expect(result).toEqual({ stored: 1 });
    const [stored] = tx.ewsAlert.createMany.mock.calls[0][0].data;
    expect(stored.ukoId).toBe(7n);
    expect(stored.detectedOn).toEqual(date('2026-10-29'));
    expect(stored).not.toHaveProperty('ukoCode');
  });

  it('rejects a batch naming an unknown UKO and stores nothing', async () => {
    const { service, tx } = setup();
    await expect(
      service.ingest({
        asOf: '2026-10-30',
        reset: true,
        alerts: [
          alert,
          Object.assign(new IngestEwsAlertDto(), alert, { ukoCode: '9999' }),
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.ewsAlert.deleteMany).not.toHaveBeenCalled();
    expect(tx.ewsAlert.createMany).not.toHaveBeenCalled();
  });
});

describe('EwsService.forUko', () => {
  it('returns every alert still true on the latest run', async () => {
    const { service } = setup([
      row({ isActive: true, metric: 'dpk', detectedOn: date('2026-10-12') }),
      row({ isActive: true, metric: 'cof', rule: 'forecast' }),
    ]);
    const { alerts } = await service.forUko('1001');
    expect(alerts.map((a) => a.id)).toEqual([
      'dpk-drift-2026-10-12',
      'cof-forecast-2026-10-20',
    ]);
  });

  it('asks only for active alerts and DPK shocks', async () => {
    const { service, prisma } = setup();
    await service.forUko('1001');
    expect(prisma.ewsAlert.findMany.mock.calls[0][0].where).toEqual({
      uko: { code: '1001' },
      OR: [{ isActive: true }, { metric: 'dpk', rule: 'band' }],
    });
  });

  it('drops a recovered shock from alerts but keeps it on the chart', async () => {
    const { service } = setup([
      row({
        rule: 'band',
        isActive: false,
        detectedOn: date('2026-03-01'),
        lastSeenOn: date('2026-03-03'),
      }),
    ]);
    const { alerts, anomalyDates } = await service.forUko('1001');
    expect(alerts).toEqual([]);
    expect([...anomalyDates]).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
    ]);
  });

  it('does not treat other metrics as DPK anomalies', async () => {
    const { service } = setup([row({ metric: 'cir', rule: 'band' })]);
    const { anomalyDates } = await service.forUko('1001');
    expect(anomalyDates.size).toBe(0);
  });
});

describe('toStatus', () => {
  type Severity = 'info' | 'warning' | 'critical';
  const make = (severity: Severity) => ({
    id: severity,
    severity,
    title: '',
    description: '',
  });

  it('does not count info alerts as active', () => {
    expect(toStatus([make('info')])).toEqual({
      level: 'info',
      label: 'Normal',
      activeAlerts: 0,
    });
  });

  it('uses the worst severity', () => {
    const status = toStatus([make('warning'), make('critical')]);
    expect(status.level).toBe('critical');
    expect(status.activeAlerts).toBe(2);
  });

  // EWS BAB 3: the UKO takes its worst active alert (W1, Q6); Info alerts never raise it (W6).
  const normal: UkoStatus = { level: 'info', label: 'Normal', activeAlerts: 0 };
  it.each<{ name: string; severities: Severity[]; expected: UkoStatus }>([
    { name: 'no alerts (Q6)', severities: [], expected: normal },
    { name: 'Info only (W6)', severities: ['info', 'info'], expected: normal },
    {
      name: 'Warning beside Info (W1, W6)',
      severities: ['info', 'warning'],
      expected: { level: 'warning', label: 'Perlu perhatian', activeAlerts: 1 },
    },
    {
      name: 'Critical over Warning and Info (W1, Q6)',
      severities: ['info', 'warning', 'critical'],
      expected: { level: 'critical', label: 'Perlu tindakan', activeAlerts: 2 },
    },
    {
      name: 'several Warnings stay Warning (W1)',
      severities: ['warning', 'warning'],
      expected: { level: 'warning', label: 'Perlu perhatian', activeAlerts: 2 },
    },
  ])('rolls up the UKO level: $name', ({ severities, expected }) => {
    expect(toStatus(severities.map(make))).toEqual(expected);
  });
});
