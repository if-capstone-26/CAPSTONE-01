import { llmDetailsByTitle } from './llm-details.js';

const RUN_METRICS = {
  overallUrgency: 'critical',
  input: {
    metrics: [
      { key: 'npl_ratio', label: 'NPL' },
      { key: 'kol2_ratio', label: 'Kol-2' },
    ],
  },
  output: {
    metrics: [
      {
        key: 'npl_ratio',
        urgency: 'critical',
        trend: 'worsening',
        insight: 'NPL 4,2% di atas median klaster 2,8%.',
      },
      {
        key: 'kol2_ratio',
        urgency: 'warning',
        trend: 'stable',
        insight: 'Kol-2 6,1% stabil.',
      },
    ],
    recommendations: [
      {
        title: 'Kunjungi debitur Kol-2.',
        related_metrics: ['kol2_ratio', 'npl_ratio', 'unknown'],
        priority: 1,
        urgency: 'critical',
      },
    ],
  },
};

describe('llmDetailsByTitle', () => {
  it('joins each recommendation with the insights of its related metrics', () => {
    const details = llmDetailsByTitle(RUN_METRICS);
    expect(details.get('Kunjungi debitur Kol-2.')).toEqual({
      urgency: 'critical',
      metrics: [
        {
          key: 'kol2_ratio',
          label: 'Kol-2',
          urgency: 'warning',
          trend: 'stable',
          insight: 'Kol-2 6,1% stabil.',
        },
        {
          key: 'npl_ratio',
          label: 'NPL',
          urgency: 'critical',
          trend: 'worsening',
          insight: 'NPL 4,2% di atas median klaster 2,8%.',
        },
      ],
    });
  });

  it('gives nothing for rule-based or malformed metrics', () => {
    expect(llmDetailsByTitle(null).size).toBe(0);
    expect(llmDetailsByTitle([{ code: 'dpk' }]).size).toBe(0);
    expect(llmDetailsByTitle({ output: { recommendations: 'x' } }).size).toBe(
      0,
    );
  });

  it('keeps unknown urgencies and missing labels safe', () => {
    const details = llmDetailsByTitle({
      output: {
        metrics: [{ key: 'cof', insight: 'CoF naik.', urgency: 'high' }],
        recommendations: [
          { title: 'Tekan CoF.', related_metrics: ['cof'], urgency: 'x' },
        ],
      },
    });
    expect(details.get('Tekan CoF.')).toEqual({
      urgency: null,
      metrics: [
        {
          key: 'cof',
          label: 'cof',
          urgency: null,
          trend: null,
          insight: 'CoF naik.',
        },
      ],
    });
  });
});
