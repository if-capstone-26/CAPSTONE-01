import { rmSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { parseCsvLine, resolveMlDataDir } from '../data/ml-csv.js';
import {
  fixtureBalance,
  fixtureDates,
  fixtureLoan,
  FIXTURE_TARGETS,
  fixtureRatio,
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
    const kpi = record?.periods['dtd'].kpis.find((k) => k.id === 'dpk');
    expect(kpi?.value).toBe(fixtureBalance('1002', last));
    expect(kpi?.target).toBeUndefined();
    expect(record?.periods['dtd'].trends.dpk.target).toBeNull();
  });

  it('puts the RKAP targets of the data month on the DPK and Total OS KPIs', async () => {
    const record = await repository.findByCode('1001');
    expect(record?.targets).toEqual({
      dpkIws: FIXTURE_TARGETS['DPK IWS'],
      dpkNws: FIXTURE_TARGETS['DPK NWS'],
      totalOs: FIXTURE_TARGETS['TOTAL OS'],
    });
    for (const id of ['dtd', 'mtd', 'mom', 'ytd', 'yoy']) {
      const kpis = record?.periods[id].kpis ?? [];
      expect(kpis.find((k) => k.id === 'dpk')?.target).toBe(
        FIXTURE_TARGETS['DPK IWS'],
      );
      expect(kpis.find((k) => k.id === 'kredit')?.target).toBe(
        FIXTURE_TARGETS['TOTAL OS'],
      );
      expect(kpis.find((k) => k.id === 'ckpn')?.target).toBeUndefined();
    }
  });

  it('leaves targets empty for an office without an RKAP plan', async () => {
    const record = await repository.findByCode('1002');
    expect(record?.targets).toEqual({
      dpkIws: null,
      dpkNws: null,
      totalOs: null,
    });
  });

  it('compares the DtD KPI with the previous day balance', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const expected =
      fixtureBalance('1001', last) / fixtureBalance('1001', last - 1) - 1;
    const kpi = record?.periods['dtd'].kpis.find((k) => k.id === 'dpk');
    expect(kpi?.change).toBeCloseTo(expected * 100, 1);
  });

  it('reads each category from its own file', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const points = record?.periods['dtd'].dpkBreakdown?.tabungan.points ?? [];
    expect(points[points.length - 1].value).toBe(
      fixtureBalance('1001', last) / 2,
    );
  });

  it('serves only KPIs backed by ml/data', async () => {
    const record = await repository.findByCode('1001');
    const ids = record?.periods['dtd'].kpis.map((k) => k.id);
    expect(ids).toEqual(['dpk', 'kredit', 'kol2', 'npl', 'ckpn']);
  });

  it('reads total OS and expresses KOL2 and NPL as a share of it', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const kpis = record?.periods['dtd'].kpis ?? [];
    expect(kpis.find((k) => k.id === 'kredit')?.value).toBe(
      fixtureLoan('1001', last),
    );
    expect(kpis.find((k) => k.id === 'kol2')?.value).toBeCloseTo(2);
    expect(kpis.find((k) => k.id === 'npl')?.value).toBeCloseTo(1);
    expect(record?.periods['dtd'].trends.kol2.target).toBe(5);
  });

  it('reads each loan segment from its own file', async () => {
    const record = await repository.findByCode('1001');
    const segments = record?.periods.ytd.loanBreakdown ?? {};
    expect(Object.keys(segments)).toEqual([
      'total',
      'mikro',
      'small',
      'medium',
      'konsumer',
    ]);
    expect(segments.mikro.points.map((p) => p.date)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('compares CKPN with the same day last year', async () => {
    const record = await repository.findByCode('1001');
    const ckpn = record?.periods['dtd'].kpis.find((k) => k.id === 'ckpn');
    expect(ckpn?.changeUnit).toBe('rupiah');
    expect(ckpn?.change).toBe(0);
  });

  it('keeps each period end and comparison point for the growth lines', async () => {
    const record = await repository.findByCode('1001');
    const last = fixtureDates().length - 1;
    const dtd = record?.positions?.dtd;
    expect(dtd?.current.dpkIws).toBe(fixtureBalance('1001', last));
    expect(dtd?.baseline.dpkIws).toBe(fixtureBalance('1001', last - 1));
    expect(dtd?.current.totalOs).toBe(fixtureLoan('1001', last));
    expect(dtd?.current.kol2).toBeCloseTo(2);
    expect(dtd?.current.dpkNws).toBeGreaterThan(0);
    expect(Object.keys(record?.positions ?? {})).toEqual([
      'dtd',
      'mtd',
      'mom',
      'ytd',
      'yoy',
    ]);
  });

  it('leaves loan positions empty for offices without lending', async () => {
    const record = await repository.findByCode('1002');
    expect(record?.positions?.dtd.current).toMatchObject({
      totalOs: null,
      kol2: null,
      npl: null,
    });
  });

  it('leaves out loan metrics for offices without lending', async () => {
    const record = await repository.findByCode('1002');
    const slice = record?.periods['dtd'];
    expect(slice?.kpis.map((k) => k.id)).toEqual(['dpk']);
    expect(slice?.loanBreakdown).toEqual({});
    expect(slice?.trends.ckpn).toBeUndefined();
  });

  it('reads ratios in percent with point changes and null when missing', async () => {
    const record = await repository.findByCode('1002');
    const last = fixtureDates().length - 1;
    const ratios = record?.periods['dtd'].ratios ?? [];
    const cof = ratios.find((r) => r.id === 'cof');
    expect(cof?.value).toBeCloseTo(fixtureRatio('COF (%)', last) * 100, 4);
    expect(cof?.change).toBeCloseTo(0.01, 4);
    expect(ratios.find((r) => r.id === 'coc')).toMatchObject({
      value: null,
      change: null,
    });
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
