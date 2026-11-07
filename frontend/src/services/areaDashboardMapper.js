import { isActionable, sortByStatus } from "../utils/status";
import {
  dpkNwsTotal,
  estimateLoanFigures,
  getDpkKpi,
  getUnitTypeLabel,
  getUpdatedAt,
  toAlerts,
  toLevel,
  unitHasLoans,
  worstLevel,
} from "./ukoDetail";

const RISK_LIMITS = { kol2: 5, npl: 3 };

function metric(value, level = "normal", target = null) {
  return { value, target, level };
}

function riskMetric(alerts, id) {
  return { value: null, max: RISK_LIMITS[id], level: worstLevel(alerts, id) };
}

export function toAreaUnit(detail) {
  const alerts = toAlerts(detail.alerts);
  const active = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  const hasLoans = unitHasLoans(detail.uko.name);
  const loans = estimateLoanFigures(detail);

  return {
    code: detail.uko.code,
    name: detail.uko.name,
    typeLabel: getUnitTypeLabel(detail.uko.name),
    hasLoans,
    status: toLevel(detail.status.level),
    alerts: active,
    dataAsOf: detail.uko.dataAsOf,
    updatedAt: getUpdatedAt(detail.uko),
    dpkIws: metric(getDpkKpi(detail).value, worstLevel(alerts, "dpk"), getDpkKpi(detail).target ?? null),
    dpkNws: metric(dpkNwsTotal(detail).at(-1)?.value ?? 0),
    totalOs: hasLoans ? metric(loans.totalOs, worstLevel(alerts, "kredit")) : null,
    kol2: hasLoans ? riskMetric(alerts, "kol2") : null,
    npl: hasLoans ? riskMetric(alerts, "npl") : null,
    ckpn: hasLoans ? { value: loans.ckpn, change: loans.ckpnChange } : null,
  };
}

function sum(units, pick) {
  return units.reduce((total, unit) => total + pick(unit), 0);
}

function sumTarget(units, pick) {
  return units.every((unit) => pick(unit).target != null) ? sum(units, (unit) => pick(unit).target) : null;
}

function latest(units, pick) {
  return units.map(pick).sort().at(-1);
}

export function toAreaDashboard(user, details) {
  const units = details.map(toAreaUnit);
  const loanUnits = units.filter((unit) => unit.hasLoans);
  const first = details[0]?.uko;

  return {
    area: {
      code: user.area?.code ?? first?.area ?? "",
      name: user.area?.name ?? first?.area ?? "",
      region: user.region?.name ?? first?.region ?? "",
      dataDate: units.length ? latest(units, (unit) => unit.dataAsOf).slice(0, 10) : null,
      updatedAt: units.length ? latest(units, (unit) => unit.updatedAt) : null,
    },
    totals: {
      unitCount: units.length,
      loanUnitCount: loanUnits.length,
      noLoanUnitCount: units.length - loanUnits.length,
      dpkIws: { value: sum(units, (unit) => unit.dpkIws.value), target: sumTarget(units, (unit) => unit.dpkIws) },
      dpkNws: { value: sum(units, (unit) => unit.dpkNws.value), target: sumTarget(units, (unit) => unit.dpkNws) },
      totalOs: { value: sum(loanUnits, (unit) => unit.totalOs.value), target: sumTarget(loanUnits, (unit) => unit.totalOs) },
      kol2: { value: null, max: RISK_LIMITS.kol2 },
      npl: { value: null, max: RISK_LIMITS.npl },
      ckpn: { value: sum(loanUnits, (unit) => unit.ckpn.value), change: sum(loanUnits, (unit) => unit.ckpn.change) },
    },
    units,
  };
}
