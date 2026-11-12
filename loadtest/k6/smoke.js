// Smoke: 1 VU for 30 s walking every journey once per iteration, to validate the scripts.
import { areaFlow, healthFlow, regionalFlow, ukoFlow } from './lib/flows.js';
import { ensureRuns } from './lib/setup.js';
import { ENDPOINTS } from './lib/scenarios.js';
import { loadSummary, reportingThresholds } from './lib/summary.js';
import { SUMMARY_TREND_STATS } from './lib/config.js';

export const options = {
  scenarios: { smoke: { executor: 'constant-vus', vus: 1, duration: __ENV.DURATION || '30s', exec: 'smoke' } },
  setupTimeout: '120s',
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: reportingThresholds(ENDPOINTS),
};

export const setup = ensureRuns;

export function smoke() {
  healthFlow();
  ukoFlow();
  areaFlow();
  regionalFlow();
}

export const handleSummary = loadSummary('smoke');
