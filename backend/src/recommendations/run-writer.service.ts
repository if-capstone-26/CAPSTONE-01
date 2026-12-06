import { Injectable } from '@nestjs/common';
import {
  ContentSource,
  Prisma,
  RunStatus,
  ScoreScope,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ITEMS_PER_CLUSTER } from './recommendations.constants.js';
import { OperationalScope } from './operational-scope.js';
import { rankCandidates, ScopedScore } from './scoring.js';

export type CandidateDraft =
  | { kind: 'existing'; recommendationId: bigint; baseScore: number }
  | { kind: 'new'; title: string; body: string; baseScore: number };

export interface ClusterDraft {
  templateId: bigint | null;
  label: string;
  description: string | null;
  source: ContentSource;
  candidates: CandidateDraft[];
}

export interface RunDraft {
  user: OperationalScope;
  periodStart: Date;
  periodEnd: Date;
  summaryText: string | null;
  metrics?: Prisma.InputJsonValue;
  modelVersion: string | null;
  inputSignature?: string | null;
  clusters: ClusterDraft[];
}

interface RankableCandidate {
  key: string;
  recommendationId: bigint;
  baseScore: number;
}

@Injectable()
export class RunWriterService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persists a run in one transaction: creates generated recommendations, ranks each cluster by display score, and marks it completed.
   * `inTransaction` runs last inside the same transaction (the ingest uses it to update the job's fingerprint).
   */
  async createRun(
    draft: RunDraft,
    inTransaction?: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<bigint> {
    return this.prisma.$transaction(async (tx) => {
      const run = await tx.summaryRun.create({
        data: {
          userId: draft.user.id,
          areaId: draft.user.areaId,
          regionId: draft.user.regionId,
          periodStart: draft.periodStart,
          periodEnd: draft.periodEnd,
          summaryText: draft.summaryText,
          metrics: draft.metrics,
          modelVersion: draft.modelVersion,
          inputSignature: draft.inputSignature ?? null,
        },
      });

      const clusters = [];
      for (const cluster of draft.clusters) {
        const candidates = await this.resolveCandidates(tx, run.id, cluster);
        clusters.push({ ...cluster, candidates });
      }

      const scores = await this.loadScores(
        tx,
        draft.user,
        clusters.flatMap((c) => c.candidates.map((x) => x.recommendationId)),
      );

      let rank = 0;
      for (const cluster of clusters) {
        const ranked = rankCandidates(
          cluster.candidates,
          scores,
          ITEMS_PER_CLUSTER,
        );
        if (ranked.length === 0) continue;
        rank += 1;
        await tx.runCluster.create({
          data: {
            summaryRunId: run.id,
            clusterTemplateId: cluster.templateId,
            label: cluster.label,
            description: cluster.description,
            source: cluster.source,
            rank,
            recommendations: {
              create: ranked.map((item, index) => ({
                recommendationId: item.recommendationId,
                displayScore: item.displayScore,
                rank: index + 1,
              })),
            },
          },
        });
      }

      await tx.summaryRun.update({
        where: { id: run.id },
        data: { status: RunStatus.completed, completedAt: new Date() },
      });
      await inTransaction?.(tx);
      return run.id;
    });
  }

  /** Creates any new (generated) recommendations for a cluster and de-duplicates its candidates. */
  private async resolveCandidates(
    tx: Prisma.TransactionClient,
    runId: bigint,
    cluster: ClusterDraft,
  ): Promise<RankableCandidate[]> {
    const candidates = new Map<string, RankableCandidate>();
    for (const candidate of cluster.candidates) {
      const recommendationId =
        candidate.kind === 'existing'
          ? candidate.recommendationId
          : (
              await tx.recommendation.create({
                data: {
                  title: candidate.title,
                  body: candidate.body,
                  baseScore: candidate.baseScore,
                  source: ContentSource.generated,
                  originRunId: runId,
                  clusterTemplateId: cluster.templateId,
                },
              })
            ).id;
      const key = recommendationId.toString();
      if (!candidates.has(key)) {
        candidates.set(key, {
          key,
          recommendationId,
          baseScore: candidate.baseScore,
        });
      }
    }
    return [...candidates.values()];
  }

  /** Loads the user-, area-, region- and global-scope scores that apply to this user, keyed by recommendation id. */
  private async loadScores(
    tx: Prisma.TransactionClient,
    user: OperationalScope,
    recommendationIds: bigint[],
  ): Promise<Map<string, ScopedScore[]>> {
    const rows = await tx.recommendationScore.findMany({
      where: {
        recommendationId: { in: recommendationIds },
        OR: [
          { scope: ScoreScope.user, userId: user.id },
          { scope: ScoreScope.area, areaId: user.areaId },
          { scope: ScoreScope.region, regionId: user.regionId },
          { scope: ScoreScope.global },
        ],
      },
      select: { recommendationId: true, scope: true, score: true },
    });
    const byKey = new Map<string, ScopedScore[]>();
    for (const row of rows) {
      const key = row.recommendationId.toString();
      byKey.set(key, [
        ...(byKey.get(key) ?? []),
        { scope: row.scope, score: row.score.toNumber() },
      ]);
    }
    return byKey;
  }
}
