import { isActionable, sortByStatus } from "../utils/status";
import {
  dpkNwsTotal,
  getDpkKpi,
  getKpi,
  getUnitTypeLabel,
  getUpdatedAt,
  hasLending,
  riskLevel,
  toAlerts,
  toLevel,
  worstLevel,
} from "./ukoDetail";

const RISK_IDS = ["kol2", "npl"];

function metric(value, level = "normal", target = null) {
  return { value, target, level };
}

function riskMetric(alerts, kpi) {
  return { value: kpi.value, max: kpi.targetMax, level: riskLevel(alerts, kpi) };
}

/** Maps one unit's detail to the area card and table row; loan fields are null without lending. */
export function toAreaUnit(detail) {
  const alerts = toAlerts(detail.alerts);
  const active = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  const hasLoans = hasLending(detail);
  const dpk = getDpkKpi(detail);
  const ckpn = hasLoans ? getKpi(detail, "ckpn") : null;

  return {
    code: detail.uko.code,
    name: detail.uko.name,
    typeLabel: getUnitTypeLabel(detail.uko.name),
    hasLoans,
    status: toLevel(detail.status.level),
    alerts: active,
    dataAsOf: detail.uko.dataAsOf,
    updatedAt: getUpdatedAt(detail.uko),
    dpkIws: metric(dpk.value, worstLevel(alerts, "dpk"), dpk.target ?? null),
    dpkNws: metric(dpkNwsTotal(detail).at(-1)?.value ?? 0),
    totalOs: hasLoans ? metric(getKpi(detail, "kredit").value, worstLevel(alerts, "kredit")) : null,
    kol2: hasLoans ? riskMetric(alerts, getKpi(detail, "kol2")) : null,
    npl: hasLoans ? riskMetric(alerts, getKpi(detail, "npl")) : null,
    ckpn: ckpn ? { value: ckpn.value, change: ckpn.change } : null,
  };
}

function sum(units, pick) {
  return units.reduce((total, unit) => total + pick(unit), 0);
}

function sumTarget(units, pick) {
  return units.every((unit) => pick(unit).target != null) ? sum(units, (unit) => pick(unit).target) : null;
}

/** Area-wide risk ratio: each unit's ratio weighted by its Total OS. */
function weightedRisk(loanUnits, id) {
  const os = sum(loanUnits, (unit) => unit.totalOs.value);
  const max = loanUnits[0]?.[id].max ?? null;
  if (!os) return { value: null, max };
  return { value: sum(loanUnits, (unit) => unit[id].value * unit.totalOs.value) / os, max };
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
      ...Object.fromEntries(RISK_IDS.map((id) => [id, weightedRisk(loanUnits, id)])),
      ckpn: { value: sum(loanUnits, (unit) => unit.ckpn.value), change: sum(loanUnits, (unit) => unit.ckpn.change) },
    },
    units,
  };
}
