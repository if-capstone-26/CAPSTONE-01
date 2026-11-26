import { rmSync } from 'node:fs';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthUser } from '../auth/auth.types.js';
import { EwsService } from '../ews/ews.service.js';
import { ForecastsService } from '../forecasts/forecasts.service.js';
import { UkoService } from './uko.service.js';
import { UkoAccessService } from './uko-access.service.js';
import { CsvUkoRepository } from './repositories/csv-uko.repository.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { writeMlFixture } from './testing/ml-fixture.js';
import { Alert } from './uko.types.js';

const KNOWN_CODES = new Set(['1001', '1002']);
const ALLOWED_CODES = new Set(['1001']);

const fakeAccess = {
  accessibleCodes: async () => ALLOWED_CODES,
  assertCanAccess: async (_user: AuthUser, code: string) => {
    const target = code.toUpperCase();
    if (!KNOWN_CODES.has(target)) throw new NotFoundException();
    if (!ALLOWED_CODES.has(target)) throw new ForbiddenException();
  },
};

const ALERT: Alert = {
  id: 'dpk-band-2026-03-14',
  severity: 'critical',
  title: 'DPK turun tajam',
  description: 'Pergerakan harian 3,2σ',
};

describe('UkoService', () => {
  let service: UkoService;
  let dataDir: string;
  const user = {} as AuthUser;
  const fakeEws = {
    forUko: vi.fn(),
  };
  const fakeForecasts = {
    forUko: vi.fn(),
  };

  beforeAll(() => {
    dataDir = writeMlFixture();
  });

  afterAll(() => rmSync(dataDir, { recursive: true }));

  beforeEach(async () => {
    fakeEws.forUko.mockResolvedValue({ alerts: [], anomalyDates: new Set() });
    fakeForecasts.forUko.mockResolvedValue({});
    const moduleRef = await Test.createTestingModule({
      providers: [
        UkoService,
        { provide: UkoRepository, useClass: CsvUkoRepository },
        { provide: UkoAccessService, useValue: fakeAccess },
        { provide: EwsService, useValue: fakeEws },
        { provide: ForecastsService, useValue: fakeForecasts },
        {
          provide: ConfigService,
          useValue: { get: () => dataDir },
        },
      ],
    }).compile();

    service = moduleRef.get(UkoService);
  });

  it('lists only UKO summaries within the jurisdiction', async () => {
    const result = await service.findAll(user);
    expect(result.map((s) => s.code)).toEqual(['1001']);
  });

  it('finds a UKO detail by its ml/data code', async () => {
    const result = await service.findByCode(user, '1001');
    expect(result.uko.code).toBe('1001');
    expect(result.uko.name).toBe('KC Satu');
    expect(result.kpis.length).toBeGreaterThan(0);
  });

  it('defaults to the "dtd" period when none is given', async () => {
    const result = await service.findByCode(user, '1001');
    expect(result.period.active).toBe('dtd');
    expect(result.trends.dpk.points).toHaveLength(2);
  });

  it('returns data for the "mtd" period', async () => {
    const result = await service.findByCode(user, '1001', 'mtd');
    expect(result.period.active).toBe('mtd');
    expect(result.period.rangeLabel).toBe('1 Mar – 15 Mar');
  });

  it('returns month-end points for the "ytd" period', async () => {
    const result = await service.findByCode(user, '1001', 'ytd');
    expect(result.period.active).toBe('ytd');
    expect(result.trends.dpk.points.map((p) => p.date)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('returns a DPK breakdown aligned with the total DPK trend', async () => {
    const result = await service.findByCode(user, '1001');
    expect(Object.keys(result.dpkBreakdown)).toEqual([
      'tabungan',
      'deposito-iws',
      'deposito-nws',
      'giro-iws',
      'giro-nws',
      'casa-iws',
      'casa-nws',
    ]);
    expect(result.dpkBreakdown['giro-iws'].points.map((p) => p.date)).toEqual(
      result.trends.dpk.points.map((p) => p.date),
    );
  });

  it('falls back to the default period for an unknown period id', async () => {
    const result = await service.findByCode(user, '1001', 'nonexistent');
    expect(result.period.active).toBe('dtd');
  });

  it('serves stored alerts and derives the status from them', async () => {
    fakeEws.forUko.mockResolvedValue({
      alerts: [ALERT],
      anomalyDates: new Set(),
    });
    const result = await service.findByCode(user, '1001');
    expect(fakeEws.forUko).toHaveBeenCalledWith('1001');
    expect(result.alerts).toEqual([ALERT]);
    expect(result.status).toEqual({
      level: 'critical',
      label: 'Perlu tindakan',
      activeAlerts: 1,
    });
  });

  it('serves the stored t+1 forecasts of the UKO', async () => {
    const forecast = {
      date: '2026-03-16',
      value: 105,
      lower: 100,
      upper: 110,
      model: 'chronos',
    };
    fakeForecasts.forUko.mockResolvedValue({ dpk: forecast });
    const result = await service.findByCode(user, '1001');
    expect(fakeForecasts.forUko).toHaveBeenCalledWith('1001');
    expect(result.forecasts).toEqual({ dpk: forecast });
  });

  it('reports a normal status without alerts', async () => {
    const result = await service.findByCode(user, '1001');
    expect(result.status.label).toBe('Normal');
    expect(result.status.activeAlerts).toBe(0);
  });

  it('marks anomalous DPK days on daily and monthly trends', async () => {
    fakeEws.forUko.mockResolvedValue({
      alerts: [],
      anomalyDates: new Set(['2026-03-14', '2026-01-05']),
    });
    const daily = await service.findByCode(user, '1001');
    expect(
      daily.trends.dpk.points.filter((p) => p.anomaly).map((p) => p.date),
    ).toEqual(['2026-03-14']);

    const monthly = await service.findByCode(user, '1001', 'ytd');
    expect(
      monthly.trends.dpk.points.filter((p) => p.anomaly).map((p) => p.date),
    ).toEqual(['2026-01', '2026-03']);
  });

  it('throws ForbiddenException outside the jurisdiction', async () => {
    await expect(service.findByCode(user, '1002')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws NotFoundException for an unknown code', async () => {
    await expect(service.findByCode(user, 'NOPE')).rejects.toThrow(
      NotFoundException,
    );
  });
});
