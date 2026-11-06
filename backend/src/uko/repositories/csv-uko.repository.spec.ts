import { rmSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { parseCsvLine, resolveMlDataDir } from '../data/ml-csv.js';
import {
  fixtureBalance,
  fixtureDates,
  writeMlFixture,
} from '../testing/ml-fixture.js';
import { CsvUkoRepository } from './csv-uko.repository.js';

describe('CsvUkoRepository', () => {
  let dataDir: string;
  let repository: CsvUkoRepository;

  beforeAll(() => {
    dataDir = writeMlFixture();
    repository = new CsvUkoRepository({
      get: () => dataDir,
    } as unknown as ConfigService);
  });

  afterAll(() => rmSync(dataDir, { recursive: true }));

  it('lists UKO and leaves out Regional Offices', async () => {
    const summaries = await repository.findAll();
    expect(summaries.map((s) => s.code)).toEqual(['1001', '1002']);
  });

  it('reads quoted names and the last data date', async () => {
    const record = await repository.findByCode('1001');
    expect(record?.uko.region).toBe('Region 1 (Satu, Dua)');
    expect(record?.uko.dataAsOf).toBe('2026-03-15T06:00:00+07:00');
  });

  it('returns null for an unknown code', async () => {
    expect(await repository.findByCode('NOPE')).toBeNull();
  });

  it('shows the real latest balance on the DPK KPI without a target', async () => {
    const record = await repository.findByCode('1002');
    const last = fixtureDates().length - 1;
    const kpi = record?.periods['7d'].kpis.find((k) => k.id === 'dpk');
    expect(kpi?.value).toBe(fixtureBalance('1002', last));
    expect(kpi?.target).toBeUndefined();
    expect(record?.periods['7d'].trends.dpk.target).toBeNull();
  });

  it('compares the 7-day KPI with the balance seven days earlier', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const expected =
      fixtureBalance('1001', last) / fixtureBalance('1001', last - 7) - 1;
    const kpi = record?.periods['7d'].kpis.find((k) => k.id === 'dpk');
    expect(kpi?.change).toBeCloseTo(expected * 100, 1);
  });

  it('reads each category from its own file', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const points = record?.periods['7d'].dpkBreakdown?.tabungan.points ?? [];
    expect(points[points.length - 1].value).toBe(
      fixtureBalance('1001', last) / 2,
    );
  });

  it('keeps placeholder KPIs for metrics without real data yet', async () => {
    const record = await repository.findByCode('1001');
    const ids = record?.periods['7d'].kpis.map((k) => k.id);
    expect(ids).toEqual(['credit', 'cir', 'ckpn', 'dpk']);
  });
});

describe('ml-csv helpers', () => {
  it('splits quoted fields and escaped quotes', () => {
    expect(parseCsvLine('a,"b, c","d ""e"""')).toEqual(['a', 'b, c', 'd "e"']);
  });

  it('defaults to the repository ml/data folder', () => {
    expect(resolveMlDataDir().replaceAll('\\', '/')).toMatch(/ml\/data$/);
  });
});
