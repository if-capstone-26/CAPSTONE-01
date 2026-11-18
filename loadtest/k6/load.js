// Load: ramps to the demo target (12 concurrent users), then 25 and 50, holding each step.
// Env: MIX=realistic|aggregation, STEPS=12,25,50, RAMP=30s, HOLD=2m.
import { areaFlow, healthFlow, regionalFlow, ukoFlow } from './lib/flows.js';
import { ensureRuns } from './lib/setup.js';
import { rampingOptions } from './lib/scenarios.js';
import { loadSummary } from './lib/summary.js';

const steps = (__ENV.STEPS || '12,25,50').split(',').map(Number);
export const options = rampingOptions(steps, __ENV.RAMP || '30s', __ENV.HOLD || '2m');

export const setup = ensureRuns;
export const uko = () => ukoFlow();
export const area = () => areaFlow();
export const regional = () => regionalFlow();
export const health = () => healthFlow();
export const handleSummary = loadSummary('load');
