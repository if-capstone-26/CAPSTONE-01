import { formatPercent, formatPercentFlexible, getAchievement } from "../utils/format";
import { isActionable, sortByStatus } from "../utils/status";

const ACHIEVEMENT_METRICS = [
  { key: "dpkIws", label: "DPK IWS" },
  { key: "dpkNws", label: "DPK NWS" },
  { key: "totalOs", label: "Total OS" },
];

const RISK_METRICS = [
  { key: "kol2", label: "KOL2" },
  { key: "npl", label: "NPL" },
];

const CRITICAL_BELOW = 85;
const ON_TARGET_FROM = 100;

function achievementLevel(achievement) {
  if (achievement < CRITICAL_BELOW) return "kritis";
  if (achievement < ON_TARGET_FROM) return "peringatan";
  return "normal";
}

function achievementIssue({ key, label }, totals) {
  const item = totals[key];
  const achievement = getAchievement(item?.value, item?.target);
  if (achievement == null) return null;
  return { key, level: achievementLevel(achievement), title: `${label} ${formatPercent(achievement)} dari target RKAP` };
}

function riskIssue({ key, label }, totals) {
  const item = totals[key];
  if (item?.value == null || item.max == null || item.value <= item.max) return null;
  return {
    key,
    level: "kritis",
    title: `${label} ${formatPercent(item.value)}, di atas batas maks ${formatPercentFlexible(item.max)}`,
  };
}

export function getAreaIssues(totals) {
  const issues = [
    ...ACHIEVEMENT_METRICS.map((metric) => achievementIssue(metric, totals)),
    ...RISK_METRICS.map((metric) => riskIssue(metric, totals)),
  ];
  return sortByStatus(issues.filter((issue) => issue && isActionable(issue.level)));
}

export function getAreaStatus(issues, unitStatus) {
  const combined = issues[0]?.level ?? "normal";
  if (combined === "kritis") return "kritis";
  if (combined === "peringatan" || unitStatus.kritis + unitStatus.peringatan > 0) return "peringatan";
  return "normal";
}

export function countUnitStatus(units) {
  return {
    kritis: units.filter((unit) => unit.status === "kritis").length,
    peringatan: units.filter((unit) => unit.status === "peringatan").length,
    total: units.length,
  };
}
