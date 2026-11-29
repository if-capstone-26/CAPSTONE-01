import { Prisma } from '../generated/prisma/client.js';
import { toDateOnly, toId, toNumber } from '../common/serialize.js';
import { llmDetailsByTitle } from './llm-details.js';
import { MAX_SELECTIONS_PER_RUN } from './recommendations.constants.js';

export const runViewInclude = {
  clusters: {
    orderBy: { rank: 'asc' },
    include: {
      recommendations: {
        orderBy: { rank: 'asc' },
        include: { recommendation: true },
      },
    },
  },
} satisfies Prisma.SummaryRunInclude;

export const historyInclude = {
  user: { include: { uko: true } },
  area: { include: { region: true } },
  recommendation: true,
  summaryRun: { select: { id: true, periodStart: true, periodEnd: true } },
  runClusterRecommendation: {
    include: { runCluster: { select: { label: true } } },
  },
} satisfies Prisma.RecommendationSelectionInclude;

type RunWithClusters = Prisma.SummaryRunGetPayload<{
  include: typeof runViewInclude;
}>;

type SelectionWithContext = Prisma.RecommendationSelectionGetPayload<{
  include: typeof historyInclude;
}>;

/** Maps a run and the caller's selections on it to the API response shape. */
export function toRunView(
  run: RunWithClusters,
  selections: { runClusterRecommendationId: bigint; selectedAt: Date }[],
) {
  const selected = new Set(
    selections.map((s) => s.runClusterRecommendationId.toString()),
  );
  const details = llmDetailsByTitle(run.metrics);
  const submittedAt = selections.length
    ? new Date(
        Math.min(...selections.map((s) => s.selectedAt.getTime())),
      ).toISOString()
    : null;

  return {
    id: toId(run.id),
    status: run.status,
    periodStart: toDateOnly(run.periodStart),
    periodEnd: toDateOnly(run.periodEnd),
    generatedAt: (run.completedAt ?? run.createdAt).toISOString(),
    summary: run.summaryText,
    metrics: run.metrics,
    modelVersion: run.modelVersion,
    maxSelections: MAX_SELECTIONS_PER_RUN,
    clusters: run.clusters.map((cluster) => ({
      id: toId(cluster.id),
      label: cluster.label,
      description: cluster.description,
      source: cluster.source,
      rank: cluster.rank,
      items: cluster.recommendations.map((item) => ({
        id: toId(item.id),
        recommendationId: toId(item.recommendationId),
        title: item.recommendation.title,
        body: item.recommendation.body,
        source: item.recommendation.source,
        displayScore: toNumber(item.displayScore),
        rank: item.rank,
        details: details.get(item.recommendation.title) ?? null,
        selected: selected.has(item.id.toString()),
      })),
    })),
    selectedItemIds: [...selected],
    submittedAt,
  };
}

/** Maps a selection with its user, UKO, area and run context to a history entry. */
export function toHistoryItem(selection: SelectionWithContext) {
  return {
    id: toId(selection.id),
    selectedAt: selection.selectedAt.toISOString(),
    note: selection.note,
    user: { id: toId(selection.user.id), name: selection.user.fullName },
    uko: selection.user.uko
      ? { code: selection.user.uko.code, name: selection.user.uko.name }
      : null,
    area: { code: selection.area.code, name: selection.area.name },
    region: {
      code: selection.area.region.code,
      name: selection.area.region.name,
    },
    recommendation: {
      id: toId(selection.recommendation.id),
      title: selection.recommendation.title,
      body: selection.recommendation.body,
      source: selection.recommendation.source,
    },
    cluster: { label: selection.runClusterRecommendation.runCluster.label },
    run: {
      id: toId(selection.summaryRun.id),
      periodStart: toDateOnly(selection.summaryRun.periodStart),
      periodEnd: toDateOnly(selection.summaryRun.periodEnd),
    },
  };
}
