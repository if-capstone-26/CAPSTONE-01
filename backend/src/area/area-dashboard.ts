import { RISK_METRICS } from '../uko/data/portfolio-files.js';
import { Kpi, PeriodPositions, UkoDetail } from '../uko/uko.types.js';
import {
  AmountValue,
  AreaDashboard,
  AreaSummary,
  AreaTotals,
  AreaUnit,
  RiskValue,
} from './area.types.js';
import { Growth, amountGrowth, riskGrowth } from './growth.js';
import { AreaPlan, AreaTargets } from './rkap.js';

const NWS_PRODUCTS = ['tabungan', 'giro-nws', 'deposito-nws'];
const RISK_MAX = Object.fromEntries(
  RISK_METRICS.map(({ id, max }) => [id, max]),
) as Record<'kol2' | 'npl', number>;

function kpi(detail: UkoDetail, id: string): Kpi | undefined {
  return detail.kpis.find((item) => item.id === id);
}

function amount(
  item: Kpi | undefined,
  target: number | null,
  growth: Growth,
): AmountValue {
  return { value: item?.value ?? 0, target, growth };
}

function risk(
  item: Kpi | undefined,
  id: 'kol2' | 'npl',
  growth: Growth,
): RiskValue {
  return {
    value: item?.value ?? null,
    max: item?.targetMax ?? RISK_MAX[id],
    growth,
  };
}

/** Latest DPK NWS balance: Tabungan plus Giro and Deposito NWS. */
function dpkNws(detail: UkoDetail): number {
  return NWS_PRODUCTS.reduce(
    (total, id) => total + (detail.dpkBreakdown[id]?.points.at(-1)?.value ?? 0),
    0,
  );
}

/** Reduces one unit's detail to the figures the area grid shows. */
export function toAreaUnit(detail: UkoDetail): AreaUnit {
  const os = kpi(detail, 'kredit');
  const ckpn = kpi(detail, 'ckpn');
  const hasLoans = Boolean(os);
  const positions = [detail.positions];
  return {
    code: detail.uko.code,
    name: detail.uko.name,
    status: detail.status,
    alerts: detail.alerts,
    dataAsOf: detail.uko.dataAsOf,
    hasLoans,
    dpkIws: amount(
      kpi(detail, 'dpk'),
      detail.targets.dpkIws,
      amountGrowth(positions, 'dpkIws'),
    ),
    dpkNws: {
      value: dpkNws(detail),
      target: detail.targets.dpkNws,
      growth: amountGrowth(positions, 'dpkNws'),
    },
    totalOs: hasLoans
      ? amount(os, detail.targets.totalOs, amountGrowth(positions, 'totalOs'))
      : null,
    kol2: hasLoans
      ? risk(kpi(detail, 'kol2'), 'kol2', riskGrowth(positions, 'kol2'))
      : null,
    npl: hasLoans
      ? risk(kpi(detail, 'npl'), 'npl', riskGrowth(positions, 'npl'))
      : null,
    ckpn: ckpn ? { value: ckpn.value, change: ckpn.change } : null,
  };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function sumAmounts(items: AmountValue[], growth: Growth): AmountValue {
  const targets = items.map((item) => item.target);
  return {
    value: sum(items.map((item) => item.value)),
    target:
      items.length && targets.every((target) => target != null)
        ? sum(targets as number[])
        : null,
    growth,
  };
}

function weightedRisk(
  units: AreaUnit[],
  id: 'kol2' | 'npl',
  growth: Growth,
): RiskValue {
  const os = sum(units.map((unit) => unit.totalOs!.value));
  if (!os) return { value: null, max: RISK_MAX[id], growth };
  const weighted = sum(
    units.map((unit) => (unit[id]!.value ?? 0) * unit.totalOs!.value),
  );
  return { value: weighted / os, max: RISK_MAX[id], growth };
}

/** Uses the area's own RKAP target where there is one, else keeps the sum of the unit targets. */
function withTarget(
  item: AmountValue,
  target: number | undefined,
): AmountValue {
  return target == null ? item : { ...item, target };
}

/** Aggregates the units of one area into totals, with the area's RKAP targets and period growth. */
export function toAreaTotals(
  units: AreaUnit[],
  targets: AreaTargets = {},
  positions: Map<string, PeriodPositions> = new Map(),
): AreaTotals {
  const loanUnits = units.filter((unit) => unit.hasLoans);
  const all = units.map((unit) => positions.get(unit.code) ?? {});
  const lending = loanUnits.map((unit) => positions.get(unit.code) ?? {});
  return {
    unitCount: units.length,
    loanUnitCount: loanUnits.length,
    noLoanUnitCount: units.length - loanUnits.length,
    dpkIws: withTarget(
      sumAmounts(
        units.map((unit) => unit.dpkIws),
        amountGrowth(all, 'dpkIws'),
      ),
      targets.dpkIws,
    ),
    dpkNws: withTarget(
      sumAmounts(
        units.map((unit) => unit.dpkNws),
        amountGrowth(all, 'dpkNws'),
      ),
      targets.dpkNws,
    ),
    totalOs: withTarget(
      sumAmounts(
        loanUnits.map((unit) => unit.totalOs!),
        amountGrowth(lending, 'totalOs'),
      ),
      targets.totalOs,
    ),
    kol2: weightedRisk(loanUnits, 'kol2', riskGrowth(lending, 'kol2')),
    npl: weightedRisk(loanUnits, 'npl', riskGrowth(lending, 'npl')),
    ckpn: {
      value: sum(loanUnits.map((unit) => unit.ckpn?.value ?? 0)),
      change: sum(loanUnits.map((unit) => unit.ckpn?.change ?? 0)),
    },
  };
}

/** Builds the area dashboard from its units; targets come from the RKAP month of the latest unit data. */
export function toAreaDashboard(
  area: AreaSummary,
  details: UkoDetail[],
  plan: AreaPlan = new Map(),
): AreaDashboard {
  const units = details
    .map(toAreaUnit)
    .sort((a, b) => a.code.localeCompare(b.code));
  const positions = new Map(
    details.map((detail) => [detail.uko.code, detail.positions]),
  );
  const dataAsOf =
    units
      .map((unit) => unit.dataAsOf)
      .sort()
      .at(-1) ?? null;
  const targets = dataAsOf ? plan.get(dataAsOf.slice(0, 7)) : undefined;
  return {
    area: { ...area, dataAsOf },
    totals: toAreaTotals(units, targets, positions),
    units,
  };
}
