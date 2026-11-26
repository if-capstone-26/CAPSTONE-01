import { getUnitTypeLabel } from "./ukoDetail";

export const URGENCY_ORDER = ["critical", "warning", "info"];

function urgencyRank(urgency) {
  const index = URGENCY_ORDER.indexOf(urgency);
  return index === -1 ? URGENCY_ORDER.length : index;
}

export function sortClusters(clusters) {
  return [...clusters].sort(
    (a, b) =>
      Number(b.count > 0) - Number(a.count > 0) ||
      urgencyRank(a.urgency) - urgencyRank(b.urgency) ||
      b.count - a.count ||
      a.id - b.id
  );
}

export function countUnitsByUrgency(clusters) {
  const counts = Object.fromEntries(URGENCY_ORDER.map((urgency) => [urgency, 0]));
  for (const cluster of clusters) counts[cluster.urgency] = (counts[cluster.urgency] ?? 0) + cluster.count;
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

function toClusterBase(cluster) {
  return { id: cluster.id, label: cluster.label, urgency: cluster.urgency, anomalies: cluster.anomalies ?? [] };
}

function toOverview(run, totalUko, items) {
  const clusters = sortClusters(items);
  return { asOf: run.asOf, unitCount: totalUko, clusters, counts: countUnitsByUrgency(clusters) };
}

export function toAreaClusters({ run, totalUko, clusters }) {
  return toOverview(
    run,
    totalUko,
    clusters.map((cluster) => ({ ...toClusterBase(cluster), count: cluster.ukos.length, units: cluster.ukos.map(toClusterUnit) }))
  );
}

export function toRegionClusters({ run, totalUko, clusters }) {
  return toOverview(
    run,
    totalUko,
    clusters.map((cluster) => ({
      ...toClusterBase(cluster),
      count: cluster.ukoCount,
      areas: cluster.byArea.map((item) => ({ code: item.key, name: item.name, count: item.count })),
    }))
  );
}

export function toUkoCluster({ run, cluster, urgency, anomalies }) {
  return {
    asOf: run.asOf,
    cluster: cluster && { id: cluster.id, label: cluster.label, urgency: cluster.urgency },
    urgency: urgency ?? cluster?.urgency ?? "info",
    anomalies: anomalies ?? [],
  };
}
