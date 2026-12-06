import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ContentSource,
  Prisma,
  RunStatus,
  UserRole,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { recordFingerprint } from '../ingest-fingerprints/fingerprints.js';
import { toDateOnly, toId, toNumber } from '../common/serialize.js';
import { IngestRunDto } from './dto/ingest-run.dto.js';
import { toOperationalScope } from './operational-scope.js';
import { RULES_MODEL_VERSION } from './recommendations.constants.js';
import {
  CandidateDraft,
  RunDraft,
  RunWriterService,
} from './run-writer.service.js';

export interface RunSignature {
  ukoCode: string;
  inputSignature: string | null;
  periodEnd: string | null;
}

@Injectable()
export class IngestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: RunWriterService,
  ) {}

  /**
   * Stores a run produced by an external (ML) service, ranking its candidates with the same scoring as rule-based runs.
   * The run's `inputHash` becomes the `recommendations` fingerprint; a run without one forgets it, so a manual
   * delivery is never mistaken for the result of those inputs.
   */
  async ingestRun(dto: IngestRunDto): Promise<{ id: string }> {
    const user = await this.resolveUser(dto);
    if (dto.periodEnd < dto.periodStart) {
      throw new BadRequestException('periodEnd must not be before periodStart');
    }

    const templates = await this.loadTemplates(dto);
    const recommendations = await this.loadRecommendations(dto);

    const draft: RunDraft = {
      user: toOperationalScope(user),
      periodStart: new Date(dto.periodStart),
      periodEnd: new Date(dto.periodEnd),
      summaryText: dto.summaryText ?? null,
      metrics: dto.metrics as Prisma.InputJsonValue | undefined,
      modelVersion: dto.modelVersion ?? null,
      inputSignature: dto.inputSignature ?? null,
      clusters: dto.clusters.map((cluster) => {
        const template = cluster.templateCode
          ? templates.get(cluster.templateCode)!
          : null;
        return {
          templateId: template?.id ?? null,
          label: cluster.label ?? template!.name,
          description: cluster.description ?? template?.description ?? null,
          source: template ? ContentSource.catalog : ContentSource.generated,
          candidates: cluster.recommendations.map((r): CandidateDraft =>
            r.recommendationId
              ? {
                  kind: 'existing',
                  recommendationId: BigInt(r.recommendationId),
                  baseScore:
                    r.baseScore ??
                    toNumber(
                      recommendations.get(r.recommendationId)!.baseScore,
                    ),
                }
              : {
                  kind: 'new',
                  title: r.title!,
                  body: r.body!,
                  baseScore: r.baseScore ?? 0,
                },
          ),
        };
      }),
    };
    const runId = await this.writer.createRun(draft, (tx) =>
      recordFingerprint(tx, 'recommendations', dto.inputHash),
    );
    return { id: toId(runId) };
  }

  /**
   * The current ML run of every UKO that can receive one (it has an active operational user): the run the UKO
   * is shown, with its input signature, or nulls before its first run. The ML job skips UKO left out.
   */
  async currentSignatures(): Promise<RunSignature[]> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        role: UserRole.operational,
        ukoId: { not: null },
      },
      orderBy: { id: 'asc' },
      select: { id: true, uko: { select: { code: true } } },
    });
    const receivers = new Map<string, bigint>();
    for (const user of users) {
      if (user.uko && !receivers.has(user.uko.code)) {
        receivers.set(user.uko.code, user.id);
      }
    }
    const runs = await this.prisma.summaryRun.findMany({
      where: {
        userId: { in: [...receivers.values()] },
        status: RunStatus.completed,
        OR: [
          { modelVersion: null },
          { modelVersion: { not: RULES_MODEL_VERSION } },
        ],
      },
      distinct: ['userId'],
      orderBy: [{ userId: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: { userId: true, inputSignature: true, periodEnd: true },
    });
    const byUser = new Map(runs.map((run) => [run.userId, run]));
    return [...receivers].map(([ukoCode, userId]) => {
      const run = byUser.get(userId);
      return {
        ukoCode,
        inputSignature: run?.inputSignature ?? null,
        periodEnd: run ? toDateOnly(run.periodEnd) : null,
      };
    });
  }

  /** The active operational user named by `userId`, or the one assigned to the UKO `ukoCode`. */
  private async resolveUser(dto: IngestRunDto) {
    if ((dto.userId === undefined) === (dto.ukoCode === undefined)) {
      throw new BadRequestException('Give exactly one of userId or ukoCode');
    }
    if (dto.userId !== undefined) {
      const user = await this.prisma.user.findUnique({
        where: { id: BigInt(dto.userId) },
      });
      if (!user || !user.isActive || user.role !== UserRole.operational) {
        throw new BadRequestException(
          'userId must reference an active UKO (operational) user',
        );
      }
      return user;
    }
    const user = await this.prisma.user.findFirst({
      where: {
        isActive: true,
        role: UserRole.operational,
        uko: { code: dto.ukoCode },
      },
      orderBy: { id: 'asc' },
    });
    if (!user) {
      throw new BadRequestException(
        `UKO ${dto.ukoCode} has no active operational user`,
      );
    }
    return user;
  }

  /** Resolves referenced cluster template codes, rejecting unknown or inactive ones. */
  private async loadTemplates(dto: IngestRunDto) {
    const codes = [
      ...new Set(dto.clusters.flatMap((c) => c.templateCode ?? [])),
    ];
    const rows = await this.prisma.clusterTemplate.findMany({
      where: { code: { in: codes }, isActive: true },
    });
    const byCode = new Map(rows.map((t) => [t.code, t]));
    const missing = codes.filter((c) => !byCode.has(c));
    if (missing.length) {
      throw new BadRequestException(
        `Unknown cluster templates: ${missing.join(', ')}`,
      );
    }
    return byCode;
  }

  /** Resolves referenced recommendation ids, rejecting unknown or inactive ones. */
  private async loadRecommendations(dto: IngestRunDto) {
    const ids = [
      ...new Set(
        dto.clusters.flatMap((c) =>
          c.recommendations.flatMap((r) => r.recommendationId ?? []),
        ),
      ),
    ];
    const rows = await this.prisma.recommendation.findMany({
      where: { id: { in: ids.map((id) => BigInt(id)) }, isActive: true },
    });
    const byId = new Map(rows.map((r) => [r.id.toString(), r]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      throw new BadRequestException(
        `Unknown recommendations: ${missing.join(', ')}`,
      );
    }
    return byId;
  }
}
