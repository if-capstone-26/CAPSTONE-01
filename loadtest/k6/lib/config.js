// Shared configuration for the k6 scripts. Everything comes from environment variables (k6 -e).

/** Hosts a load test may target: the local machine or the load-test Compose network. */
const ALLOWED_HOSTS = ['localhost', '127.0.0.1', 'backend', 'host.docker.internal'];

function hostOf(url) {
  const match = /^https?:\/\/([^/:]+)/.exec(url);
  return match ? match[1] : '';
}

export const BASE_URL = (__ENV.BASE_URL || 'http://backend:3000').replace(/\/$/, '');
if (!ALLOWED_HOSTS.includes(hostOf(BASE_URL))) {
  throw new Error(`BASE_URL host "${hostOf(BASE_URL)}" is not local; allowed: ${ALLOWED_HOSTS.join(', ')}`);
}

function ids(name, fallback) {
  return (__ENV[name] || fallback)
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/** Seeded user ids per role (prisma/seed.ts order on a fresh database). */
export const USERS = {
  uko: ids('UKO_IDS', '4,5,6,7,8'),
  area: ids('AREA_IDS', '2,3'),
  regional: ids('REGIONAL_IDS', '1'),
};

/** Role mixes: one k6 scenario per role, VUs split by these weights. */
export const MIXES = {
  realistic: { uko: 0.6, area: 0.3, regional: 0.1 },
  aggregation: { uko: 0.3, area: 0.5, regional: 0.2 },
};

export const MIX_NAME = __ENV.MIX || 'realistic';
if (!MIXES[MIX_NAME]) throw new Error(`Unknown MIX "${MIX_NAME}"; use ${Object.keys(MIXES).join(' or ')}`);

/**
 * Splits `total` VUs across the roles of a mix by largest remainder; the parts always add up to
 * `total`. With at least one VU per role available, every role gets one, taken from the largest
 * part. Below that, the VUs go to the largest shares and the other roles get 0.
 * Examples (realistic): 12 -> uko 7, area 4, regional 1; 3 -> 1/1/1; 2 -> 1/1/0; 1 -> 1/0/0.
 */
export function splitVus(total, mix = MIXES[MIX_NAME]) {
  const roles = Object.keys(mix);
  const exact = roles.map((role) => total * mix[role]);
  const counts = exact.map((value) => Math.floor(value));
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = roles
    .map((role, i) => ({ i, rest: exact[i] - Math.floor(exact[i]) }))
    .sort((a, b) => b.rest - a.rest || mix[roles[b.i]] - mix[roles[a.i]] || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left -= 1) counts[order[k].i] += 1;
  if (total >= roles.length) {
    for (let i = 0; i < counts.length; i += 1) {
      if (counts[i] > 0) continue;
      const largest = counts.indexOf(Math.max(...counts));
      counts[largest] -= 1;
      counts[i] = 1;
    }
  }
  return Object.fromEntries(roles.map((role, i) => [role, counts[i]]));
}

export const SUMMARY_TREND_STATS = ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'];
