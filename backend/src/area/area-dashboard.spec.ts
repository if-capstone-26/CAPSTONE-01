import { Kpi, UkoDetail } from '../uko/uko.types.js';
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
    expect(dashboard.totals.kol2).toEqual({ value: 5, max: 5 });
    expect(dashboard.totals.npl).toEqual({ value: 1.75, max: 3 });
  });

  it('dates the area by its most recent unit', () => {
    expect(dashboard.area).toEqual({
      ...AREA,
      dataAsOf: '2026-10-31T06:00:00+07:00',
    });
  });

  it('leaves risk empty for an area without lending units', () => {
    const empty = toAreaDashboard(AREA, [detail('1003', [kpi('dpk', 50)])]);
    expect(empty.totals.kol2).toEqual({ value: null, max: 5 });
    expect(empty.totals.totalOs).toEqual({ value: 0, target: null });
  });

  it('takes the area RKAP targets of the month of its latest data', () => {
    const units = [lender('1001', 100, 2, 1, 10)];
    const plan = new Map([
      ['2026-09', { dpkIws: 1, dpkNws: 1, totalOs: 1 }],
      ['2026-10', { dpkIws: 120, dpkNws: 20, totalOs: 110 }],
    ]);
    const { totals } = toAreaDashboard(AREA, units, plan);
    expect(totals.dpkIws).toEqual({ value: 100, target: 120 });
    expect(totals.dpkNws).toEqual({ value: 16, target: 20 });
    expect(totals.totalOs).toEqual({ value: 100, target: 110 });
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
    expect(rows[1].dpkIws).toEqual({ value: 50, target: 40 });
    expect(totals.dpkIws).toEqual({ value: 150, target: 150 });
    expect(totals.dpkNws).toEqual({ value: 32, target: 20 });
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
