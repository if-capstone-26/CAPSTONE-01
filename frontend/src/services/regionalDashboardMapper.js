import { countUnitStatus, getAreaIssues, getAreaStatus } from "./areaHealth";

const sum = (values) => values.reduce((total, value) => total + (value ?? 0), 0);

function sumAmount(items) {
  const complete = items.length > 0 && items.every((item) => item.target != null);
  return {
    value: sum(items.map((item) => item.value)),
    target: complete ? sum(items.map((item) => item.target)) : null,
  };
}

function weightedRisk(totalsList, key) {
  const usable = totalsList.filter((totals) => totals[key].value != null && totals.totalOs.value > 0);
  const outstanding = sum(usable.map((totals) => totals.totalOs.value));
  return {
    value: outstanding ? sum(usable.map((totals) => totals[key].value * totals.totalOs.value)) / outstanding : null,
    max: totalsList[0]?.[key].max ?? null,
  };
}

function sumTotals(totalsList) {
  return {
    unitCount: sum(totalsList.map((totals) => totals.unitCount)),
    loanUnitCount: sum(totalsList.map((totals) => totals.loanUnitCount)),
    noLoanUnitCount: sum(totalsList.map((totals) => totals.noLoanUnitCount)),
    dpkIws: sumAmount(totalsList.map((totals) => totals.dpkIws)),
    dpkNws: sumAmount(totalsList.map((totals) => totals.dpkNws)),
    totalOs: sumAmount(totalsList.map((totals) => totals.totalOs)),
    kol2: weightedRisk(totalsList, "kol2"),
    npl: weightedRisk(totalsList, "npl"),
    ckpn: {
      value: sum(totalsList.map((totals) => totals.ckpn.value)),
      change: sum(totalsList.map((totals) => totals.ckpn.change)),
    },
  };
}

function toRegionalArea(dashboard) {
  const issues = getAreaIssues(dashboard.totals);
  const unitStatus = countUnitStatus(dashboard.units);
  return {
    ...dashboard,
    code: dashboard.area.code,
    name: dashboard.area.name,
    status: getAreaStatus(issues, unitStatus),
    issues,
    unitStatus,
  };
}

function latestArea(areas) {
  return areas
    .filter((entry) => entry.area.dataDate)
    .sort((a, b) => b.area.dataDate.localeCompare(a.area.dataDate))[0];
}

export function toRegionalDashboard(region, dashboards) {
  const areas = dashboards.map(toRegionalArea);
  const latest = latestArea(areas);
  return {
    region: {
      code: region?.code ?? null,
      name: region?.name ?? dashboards[0]?.area.region ?? "Regional",
    },
    dataDate: latest?.area.dataDate ?? null,
    updatedAt: latest?.area.updatedAt ?? null,
    totals: sumTotals(areas.map((entry) => entry.totals)),
    areas,
  };
}
