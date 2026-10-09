import { MetricDirection } from '../generated/prisma/client.js';

export interface MetricInput {
  code: string;
  name: string;
  unit: string | null;
  direction: MetricDirection;
  value: number;
  target: number | null;
}

export interface MetricEvaluation extends MetricInput {
  achievement: number | null;
  underperforming: boolean;
  gap: number;
}

export interface TemplateInput {
  id: bigint;
  metricCodes: string[];
}

/** Scores each metric against its target; achievement is 1.0 when exactly on target, regardless of direction. */
export function evaluateMetrics(metrics: MetricInput[]): MetricEvaluation[] {
  return metrics.map((metric) => {
    const { value, target, direction } = metric;
    if (target == null || target === 0) {
      return { ...metric, achievement: null, underperforming: false, gap: 0 };
    }
    const achievement =
      direction === MetricDirection.higher_is_better
        ? value / target
        : value === 0
          ? Number.POSITIVE_INFINITY
          : target / value;
    const gap = Math.max(0, 1 - achievement);
    return { ...metric, achievement, underperforming: gap > 0, gap };
  });
}

/**
 * Picks cluster templates for a run: templates tied to underperforming metrics first (largest gap first),
 * then general templates with no linked metrics, up to `limit`.
 */
export function pickTemplates(
  evaluations: MetricEvaluation[],
  templates: TemplateInput[],
  limit: number,
): bigint[] {
  const gapByCode = new Map(evaluations.map((e) => [e.code, e.gap]));
  const triggered = templates
    .map((t) => ({
      id: t.id,
      gap: Math.max(0, ...t.metricCodes.map((c) => gapByCode.get(c) ?? 0)),
    }))
    .filter((t) => t.gap > 0)
    .sort((a, b) => b.gap - a.gap)
    .map((t) => t.id);
  const general = templates
    .filter((t) => t.metricCodes.length === 0)
    .map((t) => t.id);
  return [...triggered, ...general].slice(0, limit);
}

/** Builds a short Indonesian summary of which KPIs missed their targets. */
export function buildSummaryText(evaluations: MetricEvaluation[]): string {
  const missed = evaluations
    .filter((e) => e.underperforming)
    .sort((a, b) => b.gap - a.gap);
  if (missed.length === 0) {
    return 'Semua KPI memenuhi target pada periode ini.';
  }
  const details = missed
    .map(
      (e) =>
        `${e.name} (${Math.round((e.achievement ?? 0) * 100)}% dari target)`,
    )
    .join(', ');
  return `${missed.length} dari ${evaluations.length} KPI di bawah target: ${details}.`;
}
