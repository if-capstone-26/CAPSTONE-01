import {
  Kpi,
  PeriodPositions,
  Positions,
  UkoDetail,
} from '../uko/uko.types.js';
import { toAreaDashboard } from './area-dashboard.js';

const AREA = {
  code: 'MEDAN-1',
  name: 'Area Medan 1',
  region: { code: 'REGION-1', name: 'Region 1' },
};

function kpi(id: string, value: number, extra: Partial<Kpi> = {}): Kpi {
  return {
    id,
    label: id,
    value,
    unit: 'rupiah',
    change: 0,
    changeUnit: 'percent',
    higherIsBetter: true,
    ...extra,
  };
}

function point(value: number) {
  return {
    title: '',
    unit: 'rupiah' as const,
    target: null,
    points: [{ date: '2026-10-31', value, anomaly: false }],
  };
}

function detail(
  code: string,
  kpis: Kpi[],
  dataAsOf = '2026-10-31T06:00:00+07:00',
  targets: UkoDetail['targets'] = { dpkIws: null, dpkNws: null, totalOs: null },
  positions: PeriodPositions = {},
): UkoDetail {
  return {
    uko: {
      code,
      name: `Unit ${code}`,
      area: AREA.name,
      region: AREA.region.name,
      dataAsOf,
    },
    period: { active: 'dtd', options: [], rangeLabel: '', compareLabel: '' },
    status: { level: 'info', label: 'Normal', activeAlerts: 0 },
    alerts: [],
    kpis,
    trends: {},
    dpkBreakdown: {
      tabungan: point(10),
      'giro-nws': point(5),
      'deposito-nws': point(1),
    },
    loanBreakdown: {},
    ratios: [],
    forecasts: {},
    targets,
    positions,
  };
}

const lender = (
  code: string,
  os: number,
  kol2: number,
  npl: number,
  ckpn: number,
) =>
  detail(code, [
    kpi('dpk', 100),
    kpi('kredit', os),
    kpi('kol2', kol2, { unit: 'percent', targetMax: 5 }),
    kpi('npl', npl, { unit: 'percent', targetMax: 3 }),
    kpi('ckpn', ckpn, { change: 2, changeUnit: 'rupiah' }),
  ]);

describe('toAreaDashboard', () => {
  const dashboard = toAreaDashboard(AREA, [
    lender('1002', 300, 6, 2, 30),
    detail('1003', [kpi('dpk', 50)], '2026-10-30T06:00:00+07:00'),
    lender('1001', 100, 2, 1, 10),
  ]);

  it('orders units by code and leaves loan fields empty for non-lenders', () => {
    expect(dashboard.units.map((unit) => unit.code)).toEqual([
      '1001',
      '1002',
      '1003',
    ]);
    const kantorKas = dashboard.units[2];
    expect(kantorKas.hasLoans).toBe(false);
    expect([
      kantorKas.totalOs,
      kantorKas.kol2,
      kantorKas.npl,
      kantorKas.ckpn,
    ]).toEqual([null, null, null, null]);
  });

  it('sums DPK over every unit and loans over lending units only', () => {
    expect(dashboard.totals).toMatchObject({
      unitCount: 3,
      loanUnitCount: 2,
      noLoanUnitCount: 1,
      dpkIws: { value: 250, target: null },
      dpkNws: { value: 48, target: null },
      totalOs: { value: 400, target: null },
      ckpn: { value: 40, change: 4 },
    });
  });

  it('weights KOL2 and NPL by each unit total OS', () => {
    expect(dashboard.totals.kol2).toMatchObject({ value: 5, max: 5 });
    expect(dashboard.totals.npl).toMatchObject({ value: 1.75, max: 3 });
  });

  it('dates the area by its most recent unit', () => {
    expect(dashboard.area).toEqual({
      ...AREA,
      dataAsOf: '2026-10-31T06:00:00+07:00',
    });
  });

  it('leaves risk empty for an area without lending units', () => {
    const empty = toAreaDashboard(AREA, [detail('1003', [kpi('dpk', 50)])]);
    expect(empty.totals.kol2).toMatchObject({ value: null, max: 5 });
    expect(empty.totals.totalOs).toMatchObject({ value: 0, target: null });
  });

  it('takes the area RKAP targets of the month of its latest data', () => {
    const units = [lender('1001', 100, 2, 1, 10)];
    const plan = new Map([
      ['2026-09', { dpkIws: 1, dpkNws: 1, totalOs: 1 }],
      ['2026-10', { dpkIws: 120, dpkNws: 20, totalOs: 110 }],
    ]);
    const { totals } = toAreaDashboard(AREA, units, plan);
    expect(totals.dpkIws).toMatchObject({ value: 100, target: 120 });
    expect(totals.dpkNws).toMatchObject({ value: 16, target: 20 });
    expect(totals.totalOs).toMatchObject({ value: 100, target: 110 });
  });

  it('gives each unit its own RKAP targets and keeps the area plan for the totals', () => {
    const units = [
      detail('1001', [kpi('dpk', 100), kpi('kredit', 80)], undefined, {
        dpkIws: 110,
        dpkNws: 12,
        totalOs: 90,
      }),
      detail('1002', [kpi('dpk', 50)], undefined, {
        dpkIws: 40,
        dpkNws: 8,
        totalOs: null,
      }),
    ];
    const { units: rows, totals } = toAreaDashboard(AREA, units);
    expect(rows[0]).toMatchObject({
      dpkIws: { value: 100, target: 110 },
      dpkNws: { value: 16, target: 12 },
      totalOs: { value: 80, target: 90 },
    });
    expect(rows[1].dpkIws).toMatchObject({ value: 50, target: 40 });
    expect(totals.dpkIws).toMatchObject({ value: 150, target: 150 });
    expect(totals.dpkNws).toMatchObject({ value: 32, target: 20 });
  });

  it('keeps targets empty when the plan has no entry for the data month', () => {
    const plan = new Map([['2026-09', { dpkIws: 120 }]]);
    const { totals } = toAreaDashboard(
      AREA,
      [lender('1001', 100, 2, 1, 10)],
      plan,
    );
    expect(totals.dpkIws.target).toBeNull();
  });
});

function position(
  current: Partial<Positions>,
  baseline: Partial<Positions>,
): PeriodPositions {
  const empty = {
    dpkIws: null,
    dpkNws: null,
    totalOs: null,
    kol2: null,
    npl: null,
  };
  return {
    dtd: {
      current: { ...empty, ...current },
      baseline: { ...empty, ...baseline },
    },
  };
}

const grower = (code: string, positions: PeriodPositions) =>
  detail(
    code,
    [
      kpi('dpk', 100),
      kpi('kredit', 100),
      kpi('kol2', 2, { unit: 'percent', targetMax: 5 }),
      kpi('npl', 1, { unit: 'percent', targetMax: 3 }),
    ],
    undefined,
    undefined,
    positions,
  );

describe('toAreaDashboard growth', () => {
  it('gives each unit percent growth for balances and point change for KOL2/NPL', () => {
    const { units } = toAreaDashboard(AREA, [
      grower(
        '1001',
        position(
          { dpkIws: 110, dpkNws: 20, totalOs: 100, kol2: 3, npl: 1 },
          { dpkIws: 100, dpkNws: 16, totalOs: 80, kol2: 2.5, npl: 1.2 },
        ),
      ),
    ]);
    const [unit] = units;
    expect(unit.dpkIws.growth.dtd).toBe(10);
    expect(unit.dpkNws.growth.dtd).toBe(25);
    expect(unit.totalOs!.growth.dtd).toBe(25);
    expect(unit.kol2!.growth.dtd).toBe(0.5);
    expect(unit.npl!.growth.dtd).toBe(-0.2);
    expect(unit.dpkIws.growth.mtd).toBeNull();
  });

  it('grows area totals from summed balances and OS-weighted risk', () => {
    const { totals } = toAreaDashboard(AREA, [
      grower(
        '1001',
        position(
          { dpkIws: 100, totalOs: 100, kol2: 2 },
          { dpkIws: 50, totalOs: 100, kol2: 1 },
        ),
      ),
      grower(
        '1002',
        position(
          { dpkIws: 300, totalOs: 300, kol2: 6 },
          { dpkIws: 100, totalOs: 100, kol2: 2 },
        ),
      ),
    ]);
    expect(totals.dpkIws.growth.dtd).toBe(166.7);
    expect(totals.totalOs.growth.dtd).toBe(100);
    expect(totals.kol2.growth.dtd).toBe(3.5);
  });

  it('leaves growth empty when a comparison point is missing', () => {
    const { totals } = toAreaDashboard(AREA, [
      grower('1001', position({ dpkIws: 100 }, { dpkIws: 50 })),
      grower('1002', position({ dpkIws: 100 }, {})),
    ]);
    expect(totals.dpkIws.growth.dtd).toBeNull();
    expect(totals.kol2.growth.dtd).toBeNull();
  });
});
