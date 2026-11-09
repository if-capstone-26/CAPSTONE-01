import { getStatus } from "../../utils/status";

const METRIC_SORTS = [
  { id: "dpkIws", label: "DPK IWS terendah", metric: "DPK IWS" },
  { id: "dpkNws", label: "DPK NWS terendah", metric: "DPK NWS" },
  { id: "totalOs", label: "Total OS terendah", metric: "Total OS" },
];

const ACHIEVEMENT_KEYS = ["dpkIws", "dpkNws", "totalOs"];

const FILTER_LABELS = { semua: "Semua unit", kritis: "Kritis", peringatan: "Peringatan", normal: "Normal" };

export function filterLabel(id) {
  return FILTER_LABELS[id] ?? id;
}

function metricScore(item) {
  if (!item) return Infinity;
  return item.target ? item.value / item.target : item.value;
}

function lowestAchievement(unit) {
  const scores = ACHIEVEMENT_KEYS.map((key) => unit[key]).filter((item) => item?.target).map(metricScore);
  return scores.length ? Math.min(...scores) : Infinity;
}

function byCode(a, b) {
  return a.code.localeCompare(b.code, "id", { numeric: true });
}

function byStatus(a, b) {
  return getStatus(b.status).rank - getStatus(a.status).rank || b.alerts.length - a.alerts.length || byCode(a, b);
}

function byScore(score) {
  return (a, b) => score(a) - score(b) || byCode(a, b);
}

export function hasTargets(units) {
  return units.some((unit) => ACHIEVEMENT_KEYS.some((key) => unit[key]?.target));
}

export function getSortOptions(units) {
  const withTargets = hasTargets(units);
  const options = [{ id: "status", label: "Status EWS terkritis", hint: "Kritis → Peringatan → Normal", compare: byStatus }];
  if (withTargets) {
    options.push({
      id: "achievement",
      label: "Pencapaian RKAP terendah",
      hint: "Dari metrik yang paling jauh di bawah target (DPK IWS, DPK NWS, atau Total OS)",
      compare: byScore(lowestAchievement),
    });
  }
  for (const sort of METRIC_SORTS) {
    options.push({
      id: sort.id,
      label: sort.label,
      hint: withTargets ? `Capaian target ${sort.metric}, terendah dulu` : `Nilai ${sort.metric}, terendah dulu`,
      compare: byScore((unit) => metricScore(unit[sort.id])),
    });
  }
  return options;
}

export function matchesSearch(unit, query) {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  return unit.name.toLowerCase().includes(text) || unit.code.toLowerCase().includes(text);
}

export function countByStatus(units) {
  const counts = { semua: units.length, kritis: 0, peringatan: 0, normal: 0 };
  for (const unit of units) counts[unit.status] = (counts[unit.status] ?? 0) + 1;
  return counts;
}

export function selectUnits(units, { query, filter, sortId, sortOptions }) {
  const found = units.filter((unit) => matchesSearch(unit, query));
  const visible = filter === "semua" ? found : found.filter((unit) => unit.status === filter);
  const sort = sortOptions.find((option) => option.id === sortId) ?? sortOptions[0];
  return { found, visible: [...visible].sort(sort.compare) };
}
