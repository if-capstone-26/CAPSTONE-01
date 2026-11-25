const AREA_PREFIX = "/area/";
const UNIT_SEGMENT = "/unit/";

export function areaPath(code) {
  return `${AREA_PREFIX}${encodeURIComponent(code)}`;
}

export function areaUnitPath(areaCode, unitCode) {
  return `${areaPath(areaCode)}${UNIT_SEGMENT}${encodeURIComponent(unitCode)}`;
}

export function parseRegionalPath(path) {
  if (!path.startsWith(AREA_PREFIX)) return { areaCode: null, unitCode: null };
  const [areaPart, unitPart] = path.slice(AREA_PREFIX.length).replace(/\/+$/, "").split(UNIT_SEGMENT);
  return {
    areaCode: areaPart ? decodeURIComponent(areaPart) : null,
    unitCode: unitPart ? decodeURIComponent(unitPart) : null,
  };
}
