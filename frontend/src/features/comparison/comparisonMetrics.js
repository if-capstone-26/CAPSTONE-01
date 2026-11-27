import { formatPercentFlexible } from "../../utils/format";

const DPK_SEGMENTS = ["Total", "Tabungan", "Giro", "Deposito", "CASA"];
const LOAN_SEGMENTS = ["Total", "Mikro", "Small", "Konsumer"];

export const TOTAL_SEGMENT = "Total";
export const GROWTH_PERIODS = [
  { id: "dtd", label: "DtD" },
  { id: "mtd", label: "MtD" },
  { id: "mom", label: "MoM" },
  { id: "ytd", label: "YtD" },
  { id: "yoy", label: "YoY" },
];
export const COLLAPSED_COUNT = 5;

export const COMPARISON_METRICS = [
  { id: "dpkIws", label: "DPK IWS", kind: "target", segments: DPK_SEGMENTS },
  { id: "dpkNws", label: "DPK NWS", kind: "target", segments: DPK_SEGMENTS },
  { id: "totalOs", label: "Total OS", kind: "target", segments: LOAN_SEGMENTS },
  { id: "kol2", label: "KOL2", kind: "risk" },
  { id: "npl", label: "NPL", kind: "risk" },
  { id: "ckpn", label: "CKPN", kind: "ckpn" },
];

const SCALE_HEADROOM = 1.1;

const metricOf = (entry, metric) => entry.totals[metric.id];

function hasAllTargets(entries, metric) {
  return entries.length > 0 && entries.every((entry) => metricOf(entry, metric)?.target);
}

export function describeMetric(metric, entries, entityLabel) {
  if (metric.kind === "risk") {
    const max = entries.find((entry) => metricOf(entry, metric)?.max != null);
    return `${metric.label} per ${entityLabel} dibanding batas maksimal ${formatPercentFlexible(
      max ? metricOf(max, metric).max : null
    )}. Makin kecil makin baik. Diurutkan dari yang tertinggi, jadi ${entityLabel} dengan kualitas kredit terburuk ada di atas.`;
  }
  if (metric.kind === "ckpn") {
    return "CKPN akumulasi sejak 1 Januari, dibanding periode yang sama tahun lalu. Diurutkan dari CKPN terbesar.";
  }
  if (!hasAllTargets(entries, metric)) {
    return `${metric.label} per ${entityLabel}. Target RKAP belum tersedia, jadi diurutkan dari nilai terendah.`;
  }
  return `${metric.label} dibanding target RKAP per ${entityLabel}. Diurutkan dari capaian terendah, jadi ${entityLabel} yang paling jauh dari target ada di atas.`;
}

const byName = (a, b) => a.name.localeCompare(b.name, "id", { numeric: true });

function compareNullable(a, b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}

function sortScore(metric, withTargets) {
  return (entry) => {
    const item = metricOf(entry, metric);
    if (!item || item.value == null) return null;
    if (metric.kind === "target") return withTargets ? item.value / item.target : item.value;
    return -item.value;
  };
}

export function sortForMetric(entries, metric) {
  const score = sortScore(metric, hasAllTargets(entries, metric));
  return [...entries].sort((a, b) => compareNullable(score(a), score(b)) || byName(a, b));
}

function scaleValues(item, metric) {
  if (!item || item.value == null) return [];
  if (metric.kind === "target") return [item.value, item.target ?? 0];
  if (metric.kind === "risk") return [item.value, item.max ?? 0];
  return [item.value, item.value - item.change];
}

export function scaleFor(entries, metric) {
  const values = entries.flatMap((entry) => scaleValues(metricOf(entry, metric), metric));
  return Math.max(0, ...values) * SCALE_HEADROOM || 1;
}
