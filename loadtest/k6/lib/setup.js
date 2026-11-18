// One-time, idempotent preparation (decision 4a): each UKO user in the mix gets a recommendation run,
// so GET /api/recommendations/current answers 200 under load. POST /api/recommendations/runs uses the
// backend rule engine only (no ML or LLM call) and runs here once, never inside a load scenario.
// Setup also warms the backend's ml/data cache: the first UKO detail parses every CSV (about 3-4 s).
import http from 'k6/http';
import { Trend } from 'k6/metrics';
import { BASE_URL, USERS } from './config.js';

const setupDuration = new Trend('setup_duration_ms', true);

export function ensureRuns() {
  const started = Date.now();
  const created = [];
  for (const user of USERS.uko) {
    const params = { headers: { 'X-User-Id': user }, tags: { phase: 'setup' } };
    const current = http.get(`${BASE_URL}/api/recommendations/current`, params);
    if (current.status === 404) {
      const run = http.post(`${BASE_URL}/api/recommendations/runs`, null, params);
      if (run.status !== 201) throw new Error(`setup: POST runs for user ${user} -> ${run.status}`);
      created.push(user);
    } else if (current.status !== 200) {
      throw new Error(`setup: GET current for user ${user} -> ${current.status}`);
    }
  }
  const warm = http.get(`${BASE_URL}/api/uko`, {
    headers: { 'X-User-Id': USERS.regional[0] },
    tags: { phase: 'setup' },
  });
  if (warm.status !== 200) throw new Error(`setup: warm-up GET /api/uko -> ${warm.status}`);
  const code = warm.json()[0].code;
  http.get(`${BASE_URL}/api/uko/${code}`, {
    headers: { 'X-User-Id': USERS.regional[0] },
    tags: { phase: 'setup' },
  });
  setupDuration.add(Date.now() - started, { phase: 'setup' });
  return { created };
}
