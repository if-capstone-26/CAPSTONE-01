import {
  ClusterDefinition,
  ClusterGroup,
  ClusterMember,
  ClusterSummary,
  CountItem,
  URGENCIES,
  Urgency,
  UrgencyCounts,
} from './anomaly-clusters.types.js';

const URGENCY_RANK: Record<Urgency, number> = {
  info: 0,
  warning: 1,
  critical: 2,
};

/** Counts members per urgency level, listing every level even when zero. */
export function countByUrgency(members: ClusterMember[]): UrgencyCounts {
  const counts = Object.fromEntries(
    URGENCIES.map((u) => [u, 0]),
  ) as UrgencyCounts;
  for (const member of members) counts[member.urgency] += 1;
  return counts;
}

/** Counts members per key, largest group first, ties by key. */
export function countBy(
  members: ClusterMember[],
  keyOf: (member: ClusterMember) => { key: string; name: string },
): CountItem[] {
  const items = new Map<string, CountItem>();
  for (const member of members) {
    const { key, name } = keyOf(member);
    const item = items.get(key) ?? { key, name, count: 0 };
    item.count += 1;
    items.set(key, item);
  }
  return [...items.values()].sort(
    (a, b) => b.count - a.count || a.key.localeCompare(b.key),
  );
}

/** Orders members most urgent first, then closest to the cluster centre, then by code. */
export function sortMembers(members: ClusterMember[]): ClusterMember[] {
  return [...members].sort(
    (a, b) =>
      URGENCY_RANK[b.urgency] - URGENCY_RANK[a.urgency] ||
      a.distance - b.distance ||
      a.code.localeCompare(b.code),
  );
}

/** Splits members by cluster id. */
function byCluster(members: ClusterMember[]): Map<number, ClusterMember[]> {
  const groups = new Map<number, ClusterMember[]>();
  for (const member of members) {
    const group = groups.get(member.clusterId) ?? [];
    group.push(member);
    groups.set(member.clusterId, group);
  }
  return groups;
}

/** Summarises every cluster of the run with its member counts per urgency, area and office type. */
export function summariseClusters(
  clusters: ClusterDefinition[],
  members: ClusterMember[],
): ClusterSummary[] {
  const groups = byCluster(members);
  return clusters.map(({ id, label, urgency, anomalies }) => {
    const group = groups.get(id) ?? [];
    return {
      id,
      label,
      urgency,
      anomalies,
      ukoCount: group.length,
      byUrgency: countByUrgency(group),
      byArea: countBy(group, (m) => ({ key: m.area.code, name: m.area.name })),
      byOfficeType: countBy(group, (m) => ({
        key: m.officeType,
        name: m.officeType,
      })),
    };
  });
}

/** Groups members under every cluster of the run, most urgent members first. */
export function groupByCluster(
  clusters: ClusterDefinition[],
  members: ClusterMember[],
): ClusterGroup[] {
  const groups = byCluster(members);
  return clusters.map(({ id, label, urgency, anomalies }) => {
    const group = sortMembers(groups.get(id) ?? []);
    return {
      id,
      label,
      urgency,
      anomalies,
      ukoCount: group.length,
      ukos: group.map(({ code, name, officeType, urgency, anomalies }) => ({
        code,
        name,
        officeType,
        urgency,
        anomalies,
      })),
    };
  });
}
