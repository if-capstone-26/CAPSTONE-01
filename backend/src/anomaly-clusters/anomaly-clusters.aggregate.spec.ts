import {
  countBy,
  countByUrgency,
  groupByCluster,
  sortMembers,
  summariseClusters,
} from './anomaly-clusters.aggregate.js';
import { ClusterDefinition, ClusterMember } from './anomaly-clusters.types.js';

const cluster = (id: number, label: string): ClusterDefinition => ({
  id,
  label,
  urgency: id === 0 ? 'info' : 'critical',
  anomalies: id === 0 ? [] : ['cir'],
  centroid: { cir: id },
  median: { cir: null },
});

const member = (overrides: Partial<ClusterMember>): ClusterMember => ({
  code: '1001',
  name: 'KC 1',
  area: { code: 'MEDAN-1', name: 'Area Medan 1' },
  officeType: 'CABANG',
  clusterId: 0,
  urgency: 'info',
  anomalies: [],
  distance: 1,
  values: { cir: 0.5 },
  scores: { cir: 0 },
  ...overrides,
});

const CLUSTERS = [cluster(0, 'Normal'), cluster(1, 'CIR tinggi')];
const MEMBERS = [
  member({ code: '1001' }),
  member({
    code: '1002',
    clusterId: 1,
    urgency: 'warning',
    officeType: 'KCP',
    distance: 0.5,
  }),
  member({
    code: '1003',
    clusterId: 1,
    urgency: 'critical',
    area: { code: 'MEDAN-2', name: 'Area Medan 2' },
    distance: 2,
  }),
];

describe('countByUrgency', () => {
  it('counts every level, including empty ones', () => {
    expect(countByUrgency(MEMBERS)).toEqual({
      info: 1,
      warning: 1,
      critical: 1,
    });
    expect(countByUrgency([])).toEqual({ info: 0, warning: 0, critical: 0 });
  });
});

describe('countBy', () => {
  it('puts the largest group first and breaks ties by key', () => {
    const items = countBy(
      [...MEMBERS, member({ code: '1004', officeType: 'KCP' })],
      (m) => ({ key: m.officeType, name: m.officeType }),
    );
    expect(items).toEqual([
      { key: 'CABANG', name: 'CABANG', count: 2 },
      { key: 'KCP', name: 'KCP', count: 2 },
    ]);
  });
});

describe('sortMembers', () => {
  it('orders by urgency, then distance, then code', () => {
    const sorted = sortMembers([
      member({ code: 'B', urgency: 'warning', distance: 1 }),
      member({ code: 'A', urgency: 'warning', distance: 1 }),
      member({ code: 'C', urgency: 'warning', distance: 0.1 }),
      member({ code: 'D', urgency: 'critical', distance: 9 }),
    ]);
    expect(sorted.map((m) => m.code)).toEqual(['D', 'C', 'A', 'B']);
  });
});

describe('summariseClusters', () => {
  it('lists every cluster with counts per urgency, area and office type', () => {
    const [normal, cir] = summariseClusters(CLUSTERS, MEMBERS);
    expect(normal).toMatchObject({ id: 0, label: 'Normal', ukoCount: 1 });
    expect(cir).toMatchObject({
      id: 1,
      ukoCount: 2,
      anomalies: ['cir'],
      byUrgency: { info: 0, warning: 1, critical: 1 },
    });
    expect(cir.byArea.map((a) => a.key)).toEqual(['MEDAN-1', 'MEDAN-2']);
    expect(cir.byOfficeType).toEqual([
      { key: 'CABANG', name: 'CABANG', count: 1 },
      { key: 'KCP', name: 'KCP', count: 1 },
    ]);
  });

  it('keeps clusters without members at zero', () => {
    const [, cir] = summariseClusters(CLUSTERS, [member({})]);
    expect(cir.ukoCount).toBe(0);
    expect(cir.byArea).toEqual([]);
  });

  it('does not expose centroids or medians', () => {
    const [normal] = summariseClusters(CLUSTERS, MEMBERS);
    expect(normal).not.toHaveProperty('centroid');
    expect(normal).not.toHaveProperty('median');
  });
});

describe('groupByCluster', () => {
  it('nests the members under their cluster, most urgent first', () => {
    const [normal, cir] = groupByCluster(CLUSTERS, MEMBERS);
    expect(normal.ukos.map((u) => u.code)).toEqual(['1001']);
    expect(cir.ukos.map((u) => u.code)).toEqual(['1003', '1002']);
    expect(cir.ukos[0]).toEqual({
      code: '1003',
      name: 'KC 1',
      officeType: 'CABANG',
      urgency: 'critical',
      anomalies: [],
    });
  });
});
