import { Injectable, NotFoundException } from '@nestjs/common';
import { AreaAccessService } from '../area/area-access.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ukoJurisdiction } from '../auth/jurisdiction.js';
import { toDateOnly, toNumber } from '../common/serialize.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UkoAccessService } from '../uko/uko-access.service.js';
import {
  countByUrgency,
  groupByCluster,
  sortMembers,
  summariseClusters,
} from './anomaly-clusters.aggregate.js';
import {
  ClusterDefinition,
  ClusterMember,
  MetricScores,
  MetricValues,
  RunInfo,
} from './anomaly-clusters.types.js';

interface LatestRun {
  id: bigint;
  info: RunInfo;
  clusters: ClusterDefinition[];
}

const memberInclude = {
  uko: {
    select: {
      code: true,
      name: true,
      area: { select: { code: true, name: true } },
    },
  },
} satisfies Prisma.ClusterAssignmentInclude;

type AssignmentRow = Prisma.ClusterAssignmentGetPayload<{
  include: typeof memberInclude;
}>;

/** Converts a stored assignment into the member shape served by the API. */
function toMember(row: AssignmentRow): ClusterMember {
  return {
    code: row.uko.code,
    name: row.uko.name,
    area: row.uko.area,
    officeType: row.officeType,
    clusterId: row.clusterId,
    urgency: row.urgency,
    anomalies: row.anomalies,
    distance: toNumber(row.distance),
    values: row.values as MetricValues,
    scores: row.scores as MetricScores,
  };
}

/** Drops the per-metric centroid and median from a cluster for list views. */
function brief({ id, label, urgency, anomalies }: ClusterDefinition) {
  return { id, label, urgency, anomalies };
}

@Injectable()
export class AnomalyClustersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly areas: AreaAccessService,
    private readonly ukos: UkoAccessService,
  ) {}

  /** Summarises every cluster over the UKOs in the caller's jurisdiction. */
  async summary(user: AuthUser) {
    const run = await this.latestRun();
    const members = await this.members(run.id, ukoJurisdiction(user));
    return {
      run: run.info,
      totalUko: members.length,
      byUrgency: countByUrgency(members),
      clusters: summariseClusters(run.clusters, members),
    };
  }

  /** Returns one cluster with its members in the caller's jurisdiction. */
  async cluster(user: AuthUser, clusterId: number) {
    const run = await this.latestRun();
    const cluster = run.clusters.find((c) => c.id === clusterId);
    if (!cluster) throw new NotFoundException(`Cluster ${clusterId} not found`);
    const members = await this.members(
      run.id,
      ukoJurisdiction(user),
      clusterId,
    );
    return {
      run: run.info,
      cluster,
      ukoCount: members.length,
      byUrgency: countByUrgency(members),
      members: sortMembers(members),
    };
  }

  /** Groups one area's UKOs by cluster; 404/403 when the area is unknown or outside the jurisdiction. */
  async forArea(user: AuthUser, code: string) {
    const area = await this.areas.assertCanAccess(user, code);
    const run = await this.latestRun();
    const members = await this.members(run.id, { areaId: area.id });
    return {
      run: run.info,
      area: { code: area.code, name: area.name },
      totalUko: members.length,
      byUrgency: countByUrgency(members),
      clusters: groupByCluster(run.clusters, members),
    };
  }

  /** Returns the cluster of one UKO; 404/403 when the UKO is unknown or outside the jurisdiction. */
  async forUko(user: AuthUser, code: string) {
    await this.ukos.assertCanAccess(user, code);
    const run = await this.latestRun();
    const [member] = await this.members(run.id, { code: code.toUpperCase() });
    if (!member) {
      throw new NotFoundException(
        `UKO "${code}" is not in the latest clustering run`,
      );
    }
    const cluster = run.clusters.find((c) => c.id === member.clusterId);
    return {
      run: run.info,
      uko: { code: member.code, name: member.name, area: member.area },
      cluster: cluster ? brief(cluster) : null,
      officeType: member.officeType,
      urgency: member.urgency,
      anomalies: member.anomalies,
      distance: member.distance,
      values: member.values,
      scores: member.scores,
    };
  }

  /** Loads the most recently ingested run; 404 when none exists yet. */
  private async latestRun(): Promise<LatestRun> {
    const run = await this.prisma.clusteringRun.findFirst({
      orderBy: { id: 'desc' },
    });
    if (!run)
      throw new NotFoundException('No anomaly clustering run ingested yet');
    return {
      id: run.id,
      info: {
        modelVersion: run.modelVersion,
        asOf: toDateOnly(run.asOf),
        createdAt: run.createdAt.toISOString(),
        metrics: run.metrics,
      },
      clusters: run.clusters as unknown as ClusterDefinition[],
    };
  }

  /** Loads a run's assignments for the UKOs matching the filter, optionally one cluster only. */
  private async members(
    runId: bigint,
    uko: Prisma.UkoWhereInput,
    clusterId?: number,
  ): Promise<ClusterMember[]> {
    const rows = await this.prisma.clusterAssignment.findMany({
      where: { runId, clusterId, uko },
      include: memberInclude,
      orderBy: { uko: { code: 'asc' } },
    });
    return rows.map(toMember);
  }
}
