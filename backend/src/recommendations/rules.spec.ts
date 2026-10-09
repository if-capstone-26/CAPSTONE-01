import { MetricDirection } from '../generated/prisma/client.js';
import {
  buildSummaryText,
  evaluateMetrics,
  MetricInput,
  pickTemplates,
} from './rules.js';

const metric = (
  code: string,
  value: number,
  target: number | null,
  direction: MetricDirection = MetricDirection.higher_is_better,
): MetricInput => ({ code, name: code, unit: null, direction, value, target });

describe('evaluateMetrics', () => {
  it('flags a higher-is-better metric below target', () => {
    const [e] = evaluateMetrics([metric('DPK', 80, 100)]);
    expect(e.achievement).toBeCloseTo(0.8);
    expect(e.underperforming).toBe(true);
    expect(e.gap).toBeCloseTo(0.2);
  });

  it('flags a lower-is-better metric above its limit', () => {
    const [e] = evaluateMetrics([
      metric('CIR', 80, 64, MetricDirection.lower_is_better),
    ]);
    expect(e.achievement).toBeCloseTo(0.8);
    expect(e.underperforming).toBe(true);
  });

  it('does not flag metrics on target or without a target', () => {
    const evaluations = evaluateMetrics([
      metric('A', 100, 100),
      metric('B', 50, null),
    ]);
    expect(evaluations.every((e) => !e.underperforming)).toBe(true);
  });
});

describe('pickTemplates', () => {
  const templates = [
    { id: 1n, metricCodes: ['DPK'] },
    { id: 2n, metricCodes: ['KREDIT'] },
    { id: 3n, metricCodes: ['CIR'] },
    { id: 4n, metricCodes: [] },
  ];

  it('orders triggered templates by gap, then fills with general ones', () => {
    const evaluations = evaluateMetrics([
      metric('DPK', 90, 100),
      metric('KREDIT', 50, 100),
      metric('CIR', 60, 65, MetricDirection.lower_is_better),
    ]);
    expect(pickTemplates(evaluations, templates, 3)).toEqual([2n, 1n, 4n]);
  });

  it('falls back to general templates when every KPI is on target', () => {
    const evaluations = evaluateMetrics([metric('DPK', 120, 100)]);
    expect(pickTemplates(evaluations, templates, 3)).toEqual([4n]);
  });
});

describe('buildSummaryText', () => {
  it('lists missed KPIs, worst first', () => {
    const text = buildSummaryText(
      evaluateMetrics([metric('DPK', 90, 100), metric('KREDIT', 50, 100)]),
    );
    expect(text).toBe(
      '2 dari 2 KPI di bawah target: KREDIT (50% dari target), DPK (90% dari target).',
    );
  });

  it('reports when every KPI meets its target', () => {
    expect(buildSummaryText(evaluateMetrics([metric('DPK', 100, 100)]))).toBe(
      'Semua KPI memenuhi target pada periode ini.',
    );
  });
});
