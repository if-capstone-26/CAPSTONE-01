// User journeys (read-only), following what the frontend calls. POST runs and selections are never
// part of a journey.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, USERS } from './config.js';

/** Periods the frontend loads together when it opens a UKO detail (ukoDashboardMapper PERIOD_IDS). */
const PERIODS = ['7d', 'mtd', 'ytd'];

/** Tags every load request so setup traffic can be told apart in the summary. */
function params(userId, name) {
  return {
    headers: userId ? { 'X-User-Id': userId } : {},
    tags: { name, phase: 'load' },
  };
}

function get(path, userId, name) {
  return http.get(`${BASE_URL}${path}`, params(userId, name));
}

/** Deterministic think time of 1-3 s per VU and iteration (mulberry32), instead of Math.random. */
function thinkTime() {
  let seed = (__VU * 100003 + __ITER * 7919) >>> 0;
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const unit = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  sleep(1 + 2 * unit);
}

function pick(list) {
  return list[(__VU + __ITER) % list.length];
}

function ok(res, label) {
  check(res, { [`${label} is 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  return res;
}

/**
 * Parses the JSON body of a 2xx response. A failed or unparsable response fails a check and
 * returns null instead of throwing, so the iteration ends cleanly and the error is counted.
 */
function json(res, label) {
  if (!check(res, { [`${label} is 2xx`]: (r) => r.status >= 200 && r.status < 300 })) {
    return null;
  }
  let body = null;
  try {
    body = res.json();
  } catch (_) {
    body = null;
  }
  check(body, { [`${label} has a JSON body`]: (b) => b !== null && typeof b === 'object' });
  return body;
}

/** Drill-down: the three period details of one UKO, sent in parallel like the frontend. */
function drillDown(code, userId) {
  const responses = http.batch(
    PERIODS.map((period) => [
      'GET',
      `${BASE_URL}/api/uko/${code}?period=${period}`,
      null,
      params(userId, 'GET /api/uko/:code?period'),
    ]),
  );
  responses.forEach((res) => ok(res, 'uko detail'));
}

/** Area Head: me -> area aggregate (grid) -> drill-down into one unit -> selections -> stats. */
export function areaFlow() {
  const user = pick(USERS.area);
  const me = json(get('/api/me', user, 'GET /api/me'), 'me');
  thinkTime();
  if (!me || !me.area) return;
  const dashboard = json(get(`/api/areas/${me.area.code}`, user, 'GET /api/areas/:code'), 'area dashboard');
  thinkTime();
  if (!dashboard || !Array.isArray(dashboard.units) || !dashboard.units.length) return;
  drillDown(dashboard.units[(__VU + __ITER) % dashboard.units.length].code, user);
  thinkTime();
  ok(get('/api/selections', user, 'GET /api/selections'), 'selections');
  thinkTime();
  ok(get('/api/selections/stats', user, 'GET /api/selections/stats'), 'stats');
  thinkTime();
}

/** UKO Head: me -> own UKO detail (three periods) -> recommendations/current. */
export function ukoFlow() {
  const user = pick(USERS.uko);
  const me = json(get('/api/me', user, 'GET /api/me'), 'me');
  thinkTime();
  if (!me || !me.uko) return;
  drillDown(me.uko.code, user);
  thinkTime();
  ok(get('/api/recommendations/current', user, 'GET /api/recommendations/current'), 'current run');
  thinkTime();
}

/** Regional Head: me -> uko list -> areas -> one area aggregate (read-only). */
export function regionalFlow() {
  const user = pick(USERS.regional);
  ok(get('/api/me', user, 'GET /api/me'), 'me');
  thinkTime();
  ok(get('/api/uko', user, 'GET /api/uko'), 'uko list');
  thinkTime();
  const areas = json(get('/api/areas', user, 'GET /api/areas'), 'areas');
  thinkTime();
  if (!Array.isArray(areas) || !areas.length) return;
  ok(get(`/api/areas/${pick(areas).code}`, user, 'GET /api/areas/:code'), 'area dashboard');
  thinkTime();
}

/** Liveness baseline without database work. */
export function healthFlow() {
  ok(get('/api/health', null, 'GET /api/health'), 'health');
  sleep(1);
}
