const UNIT_PREFIX = "/unit/";

export function unitPath(code) {
  return `${UNIT_PREFIX}${encodeURIComponent(code)}`;
}

export function parseUnitCode(path) {
  if (!path.startsWith(UNIT_PREFIX)) return null;
  const code = decodeURIComponent(path.slice(UNIT_PREFIX.length)).replace(/\/+$/, "");
  return code || null;
}

export const HOME_PATH = "/";
