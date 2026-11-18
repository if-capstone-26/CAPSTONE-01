export const URGENCIES = ['info', 'warning', 'critical'] as const;
export type Urgency = (typeof URGENCIES)[number];
export type UrgencyCounts = Record<Urgency, number>;

export type MetricValues = Record<string, number | null>;
export type MetricScores = Record<string, number>;

/** One cluster as defined by the ML model: its label, urgency and the metrics it is named after. */
export interface ClusterDefinition {
  id: number;
  label: string;
  urgency: Urgency;
  anomalies: string[];
  centroid: MetricScores;
  median: MetricValues;
}

/** One UKO placed in a cluster by the latest run. */
export interface ClusterMember {
  code: string;
  name: string;
  area: { code: string; name: string };
  officeType: string;
  clusterId: number;
  urgency: Urgency;
  anomalies: string[];
  distance: number;
  values: MetricValues;
  scores: MetricScores;
}

export interface RunInfo {
  modelVersion: string;
  asOf: string;
  createdAt: string;
  metrics: string[];
}

export interface CountItem {
  key: string;
  name: string;
  count: number;
}

export interface ClusterSummary {
  id: number;
  label: string;
  urgency: Urgency;
  anomalies: string[];
  ukoCount: number;
  byUrgency: UrgencyCounts;
  byArea: CountItem[];
  byOfficeType: CountItem[];
}

export interface ClusterGroup {
  id: number;
  label: string;
  urgency: Urgency;
  anomalies: string[];
  ukoCount: number;
  ukos: Pick<
    ClusterMember,
    'code' | 'name' | 'officeType' | 'urgency' | 'anomalies'
  >[];
}
