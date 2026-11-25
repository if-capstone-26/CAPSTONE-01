import { getUnitTypeLabel } from "./ukoDetail";

export const URGENCY_ORDER = ["critical", "warning", "info"];

function urgencyRank(urgency) {
  const index = URGENCY_ORDER.indexOf(urgency);
  return index === -1 ? URGENCY_ORDER.length : index;
}

export function sortClusters(clusters) {
  return [...clusters].sort(
    (a, b) =>
      Number(b.units.length > 0) - Number(a.units.length > 0) ||
      urgencyRank(a.urgency) - urgencyRank(b.urgency) ||
      b.units.length - a.units.length ||
      a.id - b.id
  );
}

export function countUnitsByUrgency(clusters) {
  const counts = Object.fromEntries(URGENCY_ORDER.map((urgency) => [urgency, 0]));
  for (const cluster of clusters) counts[cluster.urgency] = (counts[cluster.urgency] ?? 0) + cluster.units.length;
  return counts;
}

function toClusterUnit(uko) {
  return {
    code: uko.code,
    name: uko.name,
    typeLabel: getUnitTypeLabel(uko.name),
    anomalies: uko.anomalies ?? [],
  };
}

export function toAreaClusters({ run, totalUko, clusters }) {
  const items = sortClusters(
    clusters.map((cluster) => ({
      id: cluster.id,
      label: cluster.label,
      urgency: cluster.urgency,
      anomalies: cluster.anomalies ?? [],
      units: cluster.ukos.map(toClusterUnit),
    }))
  );
  return {
    asOf: run.asOf,
    unitCount: totalUko,
    clusters: items,
    counts: countUnitsByUrgency(items),
  };
}

export function toUkoCluster({ run, cluster, urgency, anomalies }) {
  return {
    asOf: run.asOf,
    cluster: cluster && { id: cluster.id, label: cluster.label, urgency: cluster.urgency },
    urgency: urgency ?? cluster?.urgency ?? "info",
    anomalies: anomalies ?? [],
  };
}
