import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ContentSource,
  Prisma,
  RunStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toNumber } from '../common/serialize.js';
import { AuthUser } from '../auth/auth.types.js';
import {
  MAX_CLUSTERS_PER_RUN,
  RULES_MODEL_VERSION,
} from './recommendations.constants.js';
import { runViewInclude, toRunView } from './recommendations.mapper.js';
import { toOperationalScope } from './operational-scope.js';
import {
  buildSummaryText,
  evaluateMetrics,
  MetricEvaluation,
  pickTemplates,
} from './rules.js';
import { RunWriterService } from './run-writer.service.js';

export type RunView = ReturnType<typeof toRunView>;

@Injectable()
export class RecommendationRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: RunWriterService,
  ) {}

  /**
   * Returns the caller's latest completed LLM (ingested) run; without one, the latest rule-based run.
   * 404 when the caller has no run at all.
   */
  async getCurrent(user: AuthUser): Promise<RunView> {
    const latest =
      (await this.latestRun(user, {
        OR: [
          { modelVersion: null },
          { modelVersion: { not: RULES_MODEL_VERSION } },
        ],
      })) ?? (await this.latestRun(user, {}));
    if (!latest) {
      throw new NotFoundException('No recommendations generated yet');
    }
    return this.getRun(user, latest.id);
  }

  /** The caller's newest completed run matching `where`. */
  private latestRun(user: AuthUser, where: Prisma.SummaryRunWhereInput) {
    return this.prisma.summaryRun.findFirst({
      where: { ...where, userId: user.id, status: RunStatus.completed },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
  }

  /** Returns one of the caller's runs with clusters, ranked items, and the caller's selections. */
  async getRun(user: AuthUser, runId: bigint): Promise<RunView> {
    const run = await this.prisma.summaryRun.findFirst({
      where: { id: runId, userId: user.id },
      include: runViewInclude,
    });
    if (!run) {
      throw new NotFoundException('Run not found');
    }
    const selections = await this.prisma.recommendationSelection.findMany({
      where: { summaryRunId: runId, userId: user.id },
      select: { runClusterRecommendationId: true, selectedAt: true },
    });
    return toRunView(run, selections);
  }

  /** Builds a new run from the caller's latest KPI period using the rule engine and catalog recommendations. */
  async generate(user: AuthUser): Promise<RunView> {
    const scope = toOperationalScope(user);
    const latest = await this.prisma.metricValue.findFirst({
      where: { userId: user.id },
      orderBy: { periodStart: 'desc' },
      select: { periodStart: true },
    });
    if (!latest) {
      throw new UnprocessableEntityException(
        'No KPI data available to generate recommendations',
      );
    }

    const values = await this.prisma.metricValue.findMany({
      where: {
        userId: user.id,
        periodStart: latest.periodStart,
        metric: { isActive: true },
      },
      include: { metric: true },
    });
    const evaluations = evaluateMetrics(
      values.map((v) => ({
        code: v.metric.code,
        name: v.metric.name,
        unit: v.metric.unit,
        direction: v.metric.direction,
        value: toNumber(v.value),
        target: v.targetValue
          ? toNumber(v.targetValue)
          : v.metric.defaultTarget
            ? toNumber(v.metric.defaultTarget)
            : null,
      })),
    );
    const periodEnd = new Date(
      Math.max(...values.map((v) => v.periodEnd.getTime())),
    );

    const templates = await this.prisma.clusterTemplate.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
      include: {
        metrics: { include: { metric: { select: { code: true } } } },
        recommendations: {
          where: { isActive: true, source: ContentSource.catalog },
          orderBy: { id: 'asc' },
        },
      },
    });
    const usable = templates.filter((t) => t.recommendations.length > 0);
    const pickedIds = pickTemplates(
      evaluations,
      usable.map((t) => ({
        id: t.id,
        metricCodes: t.metrics.map((m) => m.metric.code),
      })),
      MAX_CLUSTERS_PER_RUN,
    );
    const byId = new Map(usable.map((t) => [t.id, t]));

    const runId = await this.writer.createRun({
      user: scope,
      periodStart: latest.periodStart,
      periodEnd,
      summaryText: buildSummaryText(evaluations),
      metrics: evaluations.map(toMetricSnapshot),
      modelVersion: RULES_MODEL_VERSION,
      clusters: pickedIds.map((id) => {
        const template = byId.get(id)!;
        return {
          templateId: template.id,
          label: template.name,
          description: template.description,
          source: ContentSource.catalog,
          candidates: template.recommendations.map((r) => ({
            kind: 'existing' as const,
            recommendationId: r.id,
            baseScore: toNumber(r.baseScore),
          })),
        };
      }),
    });
    return this.getRun(user, runId);
  }
}

/** Reduces a metric evaluation to the JSON snapshot stored on the run. */
function toMetricSnapshot(e: MetricEvaluation) {
  const achievement =
    e.achievement != null && Number.isFinite(e.achievement)
      ? Math.round(e.achievement * 10_000) / 10_000
      : null;
  return {
    code: e.code,
    name: e.name,
    unit: e.unit,
    value: e.value,
    target: e.target,
    achievement,
    underperforming: e.underperforming,
  };
}
