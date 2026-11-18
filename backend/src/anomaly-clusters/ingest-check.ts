import { IngestClustersDto } from './dto/ingest-clusters.dto.js';

/** Lists the duplicate entries of a list. */
function duplicates<T>(items: T[]): T[] {
  const seen = new Set<T>();
  const repeated = new Set<T>();
  for (const item of items) (seen.has(item) ? repeated : seen).add(item);
  return [...repeated];
}

/** Checks that a metric map has exactly the run's metrics, each a finite number (or null when allowed). */
function metricMapErrors(
  where: string,
  map: Record<string, unknown>,
  metrics: Set<string>,
  allowNull: boolean,
): string[] {
  const errors: string[] = [];
  const keys = Object.keys(map);
  const missing = [...metrics].filter((m) => !(m in map));
  const extra = keys.filter((k) => !metrics.has(k));
  if (missing.length)
    errors.push(`${where} misses metrics: ${missing.join(', ')}`);
  if (extra.length)
    errors.push(`${where} has unknown metrics: ${extra.join(', ')}`);
  const invalid = keys.filter((k) => {
    const value = map[k];
    if (value === null) return !allowNull;
    return typeof value !== 'number' || !Number.isFinite(value);
  });
  if (invalid.length)
    errors.push(`${where} has invalid numbers: ${invalid.join(', ')}`);
  return errors;
}

/** Lists anomaly codes that are not metrics of the run. */
function anomalyErrors(
  where: string,
  anomalies: string[],
  metrics: Set<string>,
): string[] {
  const unknown = anomalies.filter((a) => !metrics.has(a));
  return unknown.length
    ? [`${where} has unknown anomalies: ${unknown.join(', ')}`]
    : [];
}

/** Returns every consistency problem of a clustering payload that field validation cannot catch. */
export function ingestErrors(dto: IngestClustersDto): string[] {
  const metrics = new Set(dto.metrics);
  const clusterIds = new Set(dto.clusters.map((c) => c.id));
  const errors: string[] = [];

  const repeatedMetrics = duplicates(dto.metrics);
  if (repeatedMetrics.length)
    errors.push(`Duplicate metrics: ${repeatedMetrics.join(', ')}`);
  const repeatedClusters = duplicates(dto.clusters.map((c) => c.id));
  if (repeatedClusters.length)
    errors.push(`Duplicate cluster ids: ${repeatedClusters.join(', ')}`);
  const repeatedUkos = duplicates(dto.assignments.map((a) => a.ukoCode));
  if (repeatedUkos.length)
    errors.push(`Duplicate UKO codes: ${repeatedUkos.join(', ')}`);

  for (const cluster of dto.clusters) {
    const where = `Cluster ${cluster.id}`;
    errors.push(
      ...anomalyErrors(where, cluster.anomalies, metrics),
      ...metricMapErrors(`${where} centroid`, cluster.centroid, metrics, false),
      ...metricMapErrors(`${where} median`, cluster.median, metrics, true),
    );
  }
  for (const assignment of dto.assignments) {
    const where = `UKO ${assignment.ukoCode}`;
    if (!clusterIds.has(assignment.clusterId)) {
      errors.push(`${where} is in unknown cluster ${assignment.clusterId}`);
    }
    errors.push(
      ...anomalyErrors(where, assignment.anomalies, metrics),
      ...metricMapErrors(`${where} values`, assignment.values, metrics, true),
      ...metricMapErrors(`${where} scores`, assignment.scores, metrics, false),
    );
  }
  return errors;
}
