import { sumSeries } from "../utils/series";
import { getStatus } from "../utils/status";

const SEVERITY_LEVEL = { critical: "kritis", warning: "peringatan", info: "normal" };

const UNIT_TYPES = [
  { prefix: "KCP ", type: "KCP", label: "KCP" },
  { prefix: "KC ", type: "CABANG", label: "KC" },
  { prefix: "KK ", type: "KANTOR KAS", label: "KK" },
  { prefix: "UNIT ", type: "UNIT", label: "Unit" },
];

const UPDATE_TIME = "T06:00:00+07:00";

export const dpkTotal = (detail) => detail.trends.dpk.points;
export const breakdown = (id) => (detail) => detail.dpkBreakdown[id]?.points ?? [];
export const dpkNwsTotal = (detail) =>
  sumSeries(breakdown("tabungan")(detail), breakdown("giro-nws")(detail), breakdown("deposito-nws")(detail));

export function toLevel(severity) {
  return SEVERITY_LEVEL[severity] ?? "normal";
}

function findUnitType(name) {
  return UNIT_TYPES.find(({ prefix }) => name.toUpperCase().startsWith(prefix)) ?? UNIT_TYPES.at(-1);
}

export function getUnitType(name) {
  return findUnitType(name).type;
}

export function getUnitTypeLabel(name) {
  return findUnitType(name).label;
}

/** The calendar day after a YYYY-MM-DD date. */
export function nextDay(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export function getUpdatedAt(uko) {
  return uko.updatedAt ?? `${nextDay(uko.dataAsOf.slice(0, 10))}${UPDATE_TIME}`;
}

export function toAlerts(alerts) {
  return alerts.map((alert) => ({
    id: alert.id,
    metric: alert.id.split("-")[0],
    level: toLevel(alert.severity),
    title: alert.title,
    description: alert.description,
  }));
}

export function worstLevel(alerts, metric) {
  return alerts
    .filter((alert) => alert.metric === metric)
    .reduce((worst, alert) => (getStatus(alert.level).rank > getStatus(worst).rank ? alert.level : worst), "normal");
}

/** Finds a KPI by id in one period's detail. */
export function getKpi(detail, id) {
  return detail.kpis.find((kpi) => kpi.id === id);
}

export function getDpkKpi(detail) {
  return getKpi(detail, "dpk");
}

/** Whether the unit has loans, judged by the backend sending a Total OS KPI. */
export function hasLending(detail) {
  return Boolean(getKpi(detail, "kredit"));
}

/** Worst of the EWS alert level and the over-limit level for a risk KPI. */
export function riskLevel(alerts, kpi) {
  const alertLevel = worstLevel(alerts, kpi.id);
  const limitLevel = kpi.targetMax != null && kpi.value > kpi.targetMax ? "kritis" : "normal";
  return getStatus(limitLevel).rank > getStatus(alertLevel).rank ? limitLevel : alertLevel;
}
