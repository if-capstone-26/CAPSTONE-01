import { getStatus } from "../../utils/status";
import { countByStatus, matchesSearch } from "../area/unitSelection";

const ACHIEVEMENT_KEYS = ["dpkIws", "dpkNws", "totalOs"];

const flaggedUnits = (area) => area.unitStatus.kritis + area.unitStatus.peringatan;

const byName = (a, b) => a.name.localeCompare(b.name, "id", { numeric: true });

function lowestAchievement(area) {
  const scores = ACHIEVEMENT_KEYS.map((key) => area.totals[key])
    .filter((item) => item?.target)
    .map((item) => item.value / item.target);
  return scores.length ? Math.min(...scores) : Infinity;
}

function hasTargets(areas) {
  return areas.some((area) => ACHIEVEMENT_KEYS.some((key) => area.totals[key]?.target));
}

export function getAreaSortOptions(areas) {
  const options = [
    {
      id: "status",
      label: "Status area terkritis",
      hint: "Kritis → Peringatan → Normal",
      compare: (a, b) => getStatus(b.status).rank - getStatus(a.status).rank || flaggedUnits(b) - flaggedUnits(a) || byName(a, b),
    },
  ];
  if (hasTargets(areas)) {
    options.push({
      id: "achievement",
      label: "Pencapaian RKAP terendah",
      hint: "Dari capaian DPK IWS, DPK NWS, atau Total OS yang paling rendah",
      compare: (a, b) => lowestAchievement(a) - lowestAchievement(b) || byName(a, b),
    });
  }
  options.push({
    id: "ckpn",
    label: "CKPN terbesar",
    hint: "Nilai CKPN sejak 1 Januari, terbesar dulu",
    compare: (a, b) => b.totals.ckpn.value - a.totals.ckpn.value || byName(a, b),
  });
  return options;
}

export function selectAreas(areas, { query, filter, sortId, sortOptions }) {
  const found = areas.filter((area) => matchesSearch(area, query));
  const visible = filter === "semua" ? found : found.filter((area) => area.status === filter);
  const sort = sortOptions.find((option) => option.id === sortId) ?? sortOptions[0];
  return { found, visible: [...visible].sort(sort.compare), counts: countByStatus(found) };
}
