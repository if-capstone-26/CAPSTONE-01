import { UKO_PLACEHOLDER } from "../mocks/ukoDashboard";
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

export function unitHasLoans(name) {
  return getUnitType(name) !== "KANTOR KAS";
}

function nextDay(date) {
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

export function getDpkKpi(detail) {
  return detail.kpis.find((kpi) => kpi.id === "dpk");
}

export function getPlaceholderScale(detail, placeholder = UKO_PLACEHOLDER) {
  return getDpkKpi(detail).value / placeholder.referenceDpk;
}

export function estimateLoanFigures(detail, placeholder = UKO_PLACEHOLDER) {
  const scale = getPlaceholderScale(detail, placeholder);
  const { totalOs, ckpn } = placeholder.kpis;
  return {
    totalOs: totalOs.value * scale,
    ckpn: ckpn.value * scale,
    ckpnChange: ckpn.change * scale,
  };
}
