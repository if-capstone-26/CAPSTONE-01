// Stress: keeps adding VUs past the load test until saturation shows (latency climbs, errors appear).
// Env: MIX, STEPS=50,100,150,200,300, RAMP=30s, HOLD=1m.
import { areaFlow, healthFlow, regionalFlow, ukoFlow } from './lib/flows.js';
import { ensureRuns } from './lib/setup.js';
import { rampingOptions } from './lib/scenarios.js';
import { loadSummary } from './lib/summary.js';

const steps = (__ENV.STEPS || '50,100,150,200,300').split(',').map(Number);
export const options = rampingOptions(steps, __ENV.RAMP || '30s', __ENV.HOLD || '1m');

export const setup = ensureRuns;
export const uko = () => ukoFlow();
export const area = () => areaFlow();
export const regional = () => regionalFlow();
export const health = () => healthFlow();
export const handleSummary = loadSummary('stress');
