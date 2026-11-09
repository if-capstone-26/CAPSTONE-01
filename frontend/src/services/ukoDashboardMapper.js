import { formatDateRange, formatMonthName } from "../utils/format";
import { niceAxis, sumSeries } from "../utils/series";
import { getStatus, isActionable, sortByStatus } from "../utils/status";

export const PERIOD_IDS = ["7d", "mtd", "ytd"];

const SEVERITY_LEVEL = { critical: "kritis", warning: "peringatan", info: "normal" };

const UNIT_TYPES = [
  { prefix: "KCP ", type: "KCP" },
  { prefix: "KC ", type: "CABANG" },
  { prefix: "KK ", type: "KANTOR KAS" },
  { prefix: "UNIT ", type: "UNIT" },
];

const COMPARE_LABEL = {
  "7d": () => "perubahan dalam 7 hari",
  mtd: (lastDate) => `vs akhir ${formatMonthName(previousMonth(lastDate))}`,
  ytd: (lastDate) => `vs akhir Desember ${Number(lastDate.slice(0, 4)) - 1}`,
};

const UPDATE_TIME = "T06:00:00+07:00";

const NO_LOANS_NOTE = "Tidak berlaku · tanpa pinjaman";
const MISSING_NOTE = "Data tidak tersedia";
const CKPN_COMPARE_LABEL = "vs periode sama tahun lalu";

const SUMMARY_METRICS = [
  { id: "dpk", label: "DPK" },
  { id: "kredit", label: "Total OS", needsLoans: true },
  { id: "kol2", label: "KOL2", needsLoans: true },
  { id: "npl", label: "NPL", needsLoans: true },
  { id: "ckpn", label: "CKPN", needsLoans: true },
];

const RISKS = [
  { id: "KOL2", metric: "kol2" },
  { id: "NPL", metric: "npl" },
];

const LOAN_SEGMENTS = [
  { id: "total", label: "Total" },
  { id: "mikro", label: "Mikro" },
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium" },
  { id: "konsumer", label: "Konsumer" },
];

const RATIOS = [
  {
    id: "cof",
    name: "COF",
    description: "Cost of Fund · akumulasi sejak Januari",
    reference: "Semakin kecil semakin baik",
    higherIsBetter: false,
  },
  {
    id: "coc",
    name: "COC",
    description: "Cost of Credit · akumulasi sejak Januari",
    reference: "Semakin kecil semakin baik",
    higherIsBetter: false,
    needsLoans: true,
  },
  {
    id: "cir",
    name: "CIR",
    description: "Cost to Income Ratio · bulan berjalan",
    reference: "Semakin kecil semakin baik",
    higherIsBetter: false,
  },
  {
    id: "bopo",
    name: "BOPO",
    description: "Beban Operasional / Pendapatan Operasional · bulan berjalan",
    reference: "Ideal 70–90%",
    higherIsBetter: false,
  },
];

const dpkTotal = (detail) => detail.trends.dpk.points;
const breakdown = (id) => (detail) => detail.dpkBreakdown[id]?.points ?? [];
const loanSegment = (id) => (detail) => detail.loanBreakdown?.[id]?.points ?? [];
const trend = (id) => (detail) => detail.trends[id]?.points ?? [];

const DPK_SOURCES = {
  IWS: {
    Total: dpkTotal,
    Tabungan: breakdown("tabungan"),
    Giro: breakdown("giro-iws"),
    Deposito: breakdown("deposito-iws"),
    CASA: breakdown("casa-iws"),
  },
  NWS: {
    Total: (detail) => sumSeries(breakdown("tabungan")(detail), breakdown("giro-nws")(detail), breakdown("deposito-nws")(detail)),
    Tabungan: breakdown("tabungan"),
    Giro: breakdown("giro-nws"),
    Deposito: breakdown("deposito-nws"),
    CASA: breakdown("casa-nws"),
  },
};

function previousMonth(date) {
  const [year, month] = date.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

function nextDay(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function getUpdatedAt(uko) {
  return uko.updatedAt ?? `${nextDay(uko.dataAsOf.slice(0, 10))}${UPDATE_TIME}`;
}

function getUnitType(name) {
  return UNIT_TYPES.find(({ prefix }) => name.toUpperCase().startsWith(prefix))?.type ?? "UNIT";
}

/** Finds a KPI by id in one period's detail. */
function getKpi(detail, id) {
  return detail.kpis.find((kpi) => kpi.id === id);
}

/** Whether the unit has loans, judged by the backend sending a Total OS KPI. */
function hasLending(detail) {
  return Boolean(getKpi(detail, "kredit"));
}

function getMetric(alertId) {
  return alertId.split("-")[0];
}

function worstLevel(alerts, metric) {
  return alerts
    .filter((alert) => alert.metric === metric)
    .reduce((worst, alert) => (getStatus(alert.level).rank > getStatus(worst).rank ? alert.level : worst), "normal");
}

/** Worst of the EWS alert level and the over-limit level for a risk KPI. */
function riskLevel(alerts, kpi) {
  const alertLevel = worstLevel(alerts, kpi.id);
  const limitLevel = kpi.targetMax != null && kpi.value > kpi.targetMax ? "kritis" : "normal";
  return getStatus(limitLevel).rank > getStatus(alertLevel).rank ? limitLevel : alertLevel;
}

function toAlerts(alerts) {
  return alerts.map((alert) => ({
    id: alert.id,
    metric: getMetric(alert.id),
    level: SEVERITY_LEVEL[alert.severity] ?? "normal",
    title: alert.title,
    description: alert.description,
  }));
}

function toPeriods(details) {
  return PERIOD_IDS.map((id) => {
    const detail = details[id];
    const points = dpkTotal(detail);
    const first = points[0].date;
    const last = points.at(-1).date;
    return {
      id,
      label: detail.period.options.find((option) => option.id === id)?.label ?? id,
      rangeLabel: formatDateRange(first, last),
      compareLabel: COMPARE_LABEL[id](last),
      density: id === "ytd" ? "bulanan" : "harian",
    };
  });
}

/** Builds a per-period chart from real points; the axis also fits the target line. */
function realChart(details, pick, { unit = "rupiah", target = null } = {}) {
  const periods = {};
  for (const id of PERIOD_IDS) {
    const points = pick(details[id]).map((point) => ({ ...point, anomaly: Boolean(point.anomaly) }));
    const values = points.map((point) => point.value).concat(target == null ? [] : [target]);
    periods[id] = { axis: niceAxis(values), points };
  }
  return { unit, target, periods };
}

function mapValues(object, transform) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value)]));
}

function perPeriod(details, read) {
  return Object.fromEntries(PERIOD_IDS.map((id) => [id, read(details[id])]));
}

function hasCorporateFunds(details) {
  const detail = details["7d"];
  const iws = DPK_SOURCES.IWS.Total(detail);
  const nws = DPK_SOURCES.NWS.Total(detail);
  return iws.some((point, index) => point.value !== nws[index]?.value);
}

function joinWords(words) {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} dan ${words.at(-1)}`;
}

function sentence(text) {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Loan OS charts per segment, leaving out segments the unit never lent in. */
function toLoanCharts(details) {
  const active = LOAN_SEGMENTS.filter(
    ({ id }) => id === "total" || PERIOD_IDS.some((period) => loanSegment(id)(details[period]).some((point) => point.value > 0))
  );
  return Object.fromEntries(active.map(({ id, label }) => [label, realChart(details, loanSegment(id))]));
}

function toRiskCharts(details) {
  const base = details["7d"];
  return Object.fromEntries(
    RISKS.map(({ id, metric }) => [id, realChart(details, trend(metric), { unit: "percent", target: getKpi(base, metric).targetMax })])
  );
}

/** Joins ratio display metadata with the backend values; changes are kept per period. */
function toRatios(details, hasLoans) {
  const byId = (detail) => Object.fromEntries((detail.ratios ?? []).map((ratio) => [ratio.id, ratio]));
  const ratiosByPeriod = perPeriod(details, byId);
  return RATIOS.map(({ needsLoans, ...meta }) => ({
    ...meta,
    value: ratiosByPeriod["7d"][meta.id]?.value ?? null,
    change: Object.fromEntries(PERIOD_IDS.map((id) => [id, ratiosByPeriod[id][meta.id]?.change ?? null])),
    note: needsLoans && !hasLoans ? NO_LOANS_NOTE : MISSING_NOTE,
  }));
}

function toLoanKpis(details, alerts, dataDate) {
  const base = details["7d"];
  const os = getKpi(base, "kredit");
  const ckpn = getKpi(base, "ckpn");
  return {
    totalOs: {
      value: os.value,
      target: os.target ?? null,
      status: worstLevel(alerts, "kredit"),
      change: perPeriod(details, (detail) => getKpi(detail, "kredit").change),
      risks: RISKS.map(({ id, metric }) => {
        const kpi = getKpi(base, metric);
        return { id, value: kpi.value, max: kpi.targetMax, status: riskLevel(alerts, kpi) };
      }),
    },
    ckpn: {
      value: ckpn.value,
      change: ckpn.change,
      compareLabel: CKPN_COMPARE_LABEL,
      sinceLabel: `Total sejak 1 Jan ${dataDate.slice(0, 4)}`,
    },
  };
}

export function toUkoDashboard(details) {
  const base = details["7d"];
  const alerts = toAlerts(base.alerts);
  const dataDate = base.uko.dataAsOf.slice(0, 10);
  const hasLoans = hasLending(base);
  const dpkKpi = getKpi(base, "dpk");

  return {
    unit: {
      code: base.uko.code,
      name: base.uko.name,
      type: getUnitType(base.uko.name),
      area: base.uko.area,
      region: base.uko.region,
      hasLoans,
      hasCorporateFunds: hasCorporateFunds(details),
      dataDate,
      updatedAt: getUpdatedAt(base.uko),
    },
    status: {
      level: SEVERITY_LEVEL[base.status.level] ?? "normal",
      activeAlerts: base.status.activeAlerts,
    },
    alerts,
    periods: toPeriods(details),
    kpis: {
      dpk: {
        value: dpkKpi.value,
        target: dpkKpi.target ?? null,
        status: worstLevel(alerts, "dpk"),
        change: perPeriod(details, (detail) => getKpi(detail, "dpk").change),
      },
      ...(hasLoans ? toLoanKpis(details, alerts, dataDate) : {}),
    },
    charts: {
      dpk: mapValues(DPK_SOURCES, (products) => mapValues(products, (pick) => realChart(details, pick))),
      loan: hasLoans ? toLoanCharts(details) : {},
      risk: hasLoans ? toRiskCharts(details) : {},
      ckpn: hasLoans ? realChart(details, trend("ckpn")) : null,
    },
    ratios: toRatios(details, hasLoans),
    ratiosAsOf: dataDate,
  };
}

export function toConditionSummary(detail) {
  const alerts = toAlerts(detail.alerts);
  const hasLoans = hasLending(detail);
  const [top, ...rest] = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  const notes = [...rest, ...alerts.filter((alert) => !isActionable(alert.level))];
  const safe = SUMMARY_METRICS.filter((metric) => (hasLoans || !metric.needsLoans) && !alerts.some((alert) => alert.metric === metric.id));

  return {
    generatedAt: getUpdatedAt(detail.uko),
    prioritas: top ? `${sentence(top.title)} ${sentence(top.description)}` : "Tidak ada peringatan aktif. Pertahankan kinerja unit.",
    masihAman: safe.length
      ? `${joinWords(safe.map((metric) => metric.label))} tidak memiliki peringatan aktif.`
      : "Semua metrik utama sedang memiliki peringatan.",
    perluDiperhatikan: notes.length ? notes.map((alert) => sentence(alert.title)).join(" ") : "Tidak ada catatan lain.",
  };
}
