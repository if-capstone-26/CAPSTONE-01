import { isActionable, sortByStatus } from "../utils/status";
import { getUnitTypeLabel, getUpdatedAt, riskLevel, toAlerts, toLevel, worstLevel } from "./ukoDetail";

function metric(item, level = "normal") {
  return { value: item.value, target: item.target ?? null, growth: item.growth ?? null, level };
}

function riskMetric(alerts, id, risk) {
  return { ...risk, level: riskLevel(alerts, { id, value: risk.value, targetMax: risk.max }) };
}

/** Maps one unit from GET /areas/:code to the area card and table row; loan fields stay null without lending. */
export function toAreaUnit(unit) {
  const alerts = toAlerts(unit.alerts);
  return {
    code: unit.code,
    name: unit.name,
    typeLabel: getUnitTypeLabel(unit.name),
    hasLoans: unit.hasLoans,
    status: toLevel(unit.status.level),
    alerts: sortByStatus(alerts.filter((alert) => isActionable(alert.level))),
    dataAsOf: unit.dataAsOf,
    updatedAt: getUpdatedAt(unit),
    dpkIws: metric(unit.dpkIws, worstLevel(alerts, "dpk")),
    dpkNws: metric(unit.dpkNws),
    totalOs: unit.totalOs && metric(unit.totalOs, worstLevel(alerts, "kredit")),
    kol2: unit.kol2 && riskMetric(alerts, "kol2", unit.kol2),
    npl: unit.npl && riskMetric(alerts, "npl", unit.npl),
    ckpn: unit.ckpn,
  };
}

/** Maps the backend area aggregate to the area dashboard view model. */
export function toAreaDashboard({ area, totals, units }) {
  return {
    area: {
      code: area.code,
      name: area.name,
      region: area.region.name,
      dataDate: area.dataAsOf ? area.dataAsOf.slice(0, 10) : null,
      updatedAt: area.dataAsOf ? getUpdatedAt({ dataAsOf: area.dataAsOf }) : null,
    },
    totals,
    units: units.map(toAreaUnit),
  };
}
