// Builds one k6 scenario per role with VUs proportional to the mix (never random per iteration).
import { MIX_NAME, splitVus, SUMMARY_TREND_STATS } from './config.js';
import { reportingThresholds } from './summary.js';

export const ENDPOINTS = [
  'GET /api/health',
  'GET /api/me',
  'GET /api/uko',
  'GET /api/uko/:code?period',
  'GET /api/recommendations/current',
  'GET /api/selections',
  'GET /api/selections/stats',
  'GET /api/areas',
  'GET /api/areas/:code',
];

const EXEC = { uko: 'uko', area: 'area', regional: 'regional' };

/** Ramping stages for each role: every total in `steps` is held for `hold` after a `ramp`. */
function stagesFor(role, steps, ramp, hold) {
  const stages = [];
  for (const total of steps) {
    const target = splitVus(total)[role];
    stages.push({ duration: ramp, target }, { duration: hold, target });
  }
  stages.push({ duration: ramp, target: 0 });
  return stages;
}

export function rampingOptions(steps, ramp, hold) {
  const scenarios = {
    health: { executor: 'constant-vus', vus: 1, duration: totalDuration(steps.length, ramp, hold), exec: 'health' },
  };
  for (const role of Object.keys(EXEC)) {
    // A role with 0 VUs at every step (only possible below 3 VUs) gets no scenario.
    if (steps.every((total) => splitVus(total)[role] === 0)) continue;
    scenarios[role] = {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: stagesFor(role, steps, ramp, hold),
      gracefulRampDown: '10s',
      exec: EXEC[role],
    };
  }
  return options(scenarios);
}

export function constantOptions(total, duration) {
  const split = splitVus(total);
  const scenarios = { health: { executor: 'constant-vus', vus: 1, duration, exec: 'health' } };
  for (const role of Object.keys(EXEC)) {
    if (split[role] === 0) continue; // constant-vus needs at least 1 VU
    scenarios[role] = { executor: 'constant-vus', vus: split[role], duration, exec: EXEC[role] };
  }
  return options(scenarios);
}

function seconds(value) {
  const match = /^(\d+)(s|m)$/.exec(value);
  return Number(match[1]) * (match[2] === 'm' ? 60 : 1);
}

function totalDuration(steps, ramp, hold) {
  return `${steps * (seconds(ramp) + seconds(hold)) + seconds(ramp)}s`;
}

function options(scenarios) {
  return {
    scenarios,
    setupTimeout: '120s',
    summaryTrendStats: SUMMARY_TREND_STATS,
    thresholds: reportingThresholds(ENDPOINTS),
    tags: { mix: MIX_NAME },
  };
}
