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

/** A one-UKO alert table that keeps what each daily ingest stores, for checks across consecutive runs. */
function storedAlerts() {
  let table: Record<string, unknown>[] = [];
  const ewsAlert = {
    deleteMany: vi.fn(() => {
      table = [];
    }),
    createMany: vi.fn(({ data }: { data: Record<string, unknown>[] }) => {
      table.push(...data);
      return { count: data.length };
    }),
    findMany: vi.fn(() =>
      table.filter(
        (stored) =>
          stored.isActive ||
          (stored.metric === 'dpk' && stored.rule === 'band'),
      ),
    ),
  };
  const prisma = {
    uko: { findMany: vi.fn().mockResolvedValue([{ id: 7n, code: '1001' }]) },
    ewsAlert,
    $transaction: (run: (client: { ewsAlert: typeof ewsAlert }) => unknown) =>
      run({ ewsAlert }),
  };
  return new EwsService(prisma as unknown as PrismaService);
}

/** The DPK shock alert of 29 Oct, with any fields changed. */
const shockAlert = (changes: Partial<IngestEwsAlertDto> = {}) =>
  Object.assign(
    new IngestEwsAlertDto(),
    alert,
    { severity: 'critical', isActive: true },
    changes,
  );

describe('EwsService across daily runs', () => {
  const shock = shockAlert();
  const ingestDay = (
    service: EwsService,
    asOf: string,
    alerts: IngestEwsDto['alerts'],
  ) => service.ingest({ asOf, reset: true, alerts });

  it('keeps the same alert id while an episode continues into the new day', async () => {
    const service = storedAlerts();
    await ingestDay(service, '2026-10-29', [shock]);
    const first = await service.forUko('1001');

    await ingestDay(service, '2026-10-30', [
      shockAlert({ lastSeenOn: '2026-10-30' }),
    ]);
    const next = await service.forUko('1001');

    expect(next.alerts.map((a) => a.id)).toEqual(first.alerts.map((a) => a.id));
    expect([...next.anomalyDates]).toEqual(['2026-10-29', '2026-10-30']);
  });

  it('adds only the new alert when a volatile day starts another episode', async () => {
    const service = storedAlerts();
    await ingestDay(service, '2026-10-29', [shock]);
    await ingestDay(service, '2026-10-30', [
      shockAlert({ lastSeenOn: '2026-10-30' }),
      shockAlert({
        metric: 'npl',
        rule: 'history',
        severity: 'warning',
        detectedOn: '2026-10-30',
        lastSeenOn: '2026-10-30',
      }),
    ]);
    const { alerts } = await service.forUko('1001');
    expect(alerts.map((a) => a.id)).toEqual([
      'dpk-band-2026-10-29',
      'npl-history-2026-10-30',
    ]);
  });

  it('drops an episode that ended yesterday from alerts but keeps its days on the chart', async () => {
    const service = storedAlerts();
    await ingestDay(service, '2026-10-29', [shock]);
    await ingestDay(service, '2026-10-30', [shockAlert({ isActive: false })]);
    const { alerts, anomalyDates } = await service.forUko('1001');
    expect(alerts).toEqual([]);
    expect([...anomalyDates]).toEqual(['2026-10-29']);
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
