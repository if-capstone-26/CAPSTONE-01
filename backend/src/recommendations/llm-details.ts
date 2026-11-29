import { Prisma } from '../generated/prisma/client.js';

type Urgency = 'info' | 'warning' | 'critical';

/** One metric behind a recommendation, as the LLM described it. */
export interface DetailMetric {
  key: string;
  label: string;
  urgency: Urgency | null;
  trend: string | null;
  insight: string;
}

/** Why the LLM recommended an action: its urgency and the insights of its related metrics. */
export interface RecommendationDetails {
  urgency: Urgency | null;
  metrics: DetailMetric[];
}

const URGENCIES = new Set<string>(['info', 'warning', 'critical']);

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function urgency(value: unknown): Urgency | null {
  return typeof value === 'string' && URGENCIES.has(value)
    ? (value as Urgency)
    : null;
}

/** Labels of the input metrics, e.g. npl_ratio -> NPL. */
function labelsOf(input: unknown): Map<string, string> {
  const metrics = isObject(input) ? objects(input.metrics) : [];
  return new Map(
    metrics.flatMap((m) => {
      const key = text(m.key);
      const label = text(m.label);
      return key && label ? [[key, label] as const] : [];
    }),
  );
}

/** Insight per metric key from the LLM output. */
function insightsOf(
  output: JsonObject,
  labels: Map<string, string>,
): Map<string, DetailMetric> {
  return new Map(
    objects(output.metrics).flatMap((m) => {
      const key = text(m.key);
      const insight = text(m.insight);
      if (!key || !insight) return [];
      const item: DetailMetric = {
        key,
        label: labels.get(key) ?? key,
        urgency: urgency(m.urgency),
        trend: text(m.trend),
        insight,
      };
      return [[key, item] as const];
    }),
  );
}

/**
 * Details per recommendation title from an ingested LLM run's `metrics` ({ input, output } as sent by
 * ml/scripts/llm/ingest.py). Runs without that shape (rule-based runs) give an empty map.
 */
export function llmDetailsByTitle(
  metrics: Prisma.JsonValue | null,
): Map<string, RecommendationDetails> {
  if (!isObject(metrics) || !isObject(metrics.output)) return new Map();
  const insights = insightsOf(metrics.output, labelsOf(metrics.input));
  return new Map(
    objects(metrics.output.recommendations).flatMap((rec) => {
      const title = text(rec.title);
      if (!title) return [];
      const related: unknown[] = Array.isArray(rec.related_metrics)
        ? rec.related_metrics
        : [];
      const details: RecommendationDetails = {
        urgency: urgency(rec.urgency),
        metrics: related.flatMap((key) => {
          const item = typeof key === 'string' ? insights.get(key) : undefined;
          return item ? [item] : [];
        }),
      };
      return [[title, details] as const];
    }),
  );
}
