// Soak (optional): a constant 25 VUs for 15 minutes to surface leaks or slow drift.
// Env: MIX, VUS=25, DURATION=15m.
import { areaFlow, healthFlow, regionalFlow, ukoFlow } from './lib/flows.js';
import { ensureRuns } from './lib/setup.js';
import { constantOptions } from './lib/scenarios.js';
import { loadSummary } from './lib/summary.js';

export const options = constantOptions(Number(__ENV.VUS || 25), __ENV.DURATION || '15m');

export const setup = ensureRuns;
export const uko = () => ukoFlow();
export const area = () => areaFlow();
export const regional = () => regionalFlow();
export const health = () => healthFlow();
export const handleSummary = loadSummary('soak');
