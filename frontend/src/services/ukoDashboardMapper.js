import { UKO_PLACEHOLDER } from "../mocks/ukoDashboard";
import { formatDateRange, formatMonthName } from "../utils/format";
import { niceAxis, resample, sumSeries } from "../utils/series";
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
const PENDING_NOTE = "Menunggu data";

const SUMMARY_METRICS = [
  { id: "dpk", label: "DPK" },
  { id: "kredit", label: "Total OS", needsLoans: true },
  { id: "kol2", label: "KOL2", needsLoans: true },
  { id: "npl", label: "NPL", needsLoans: true },
  { id: "ckpn", label: "CKPN", needsLoans: true },
];

const dpkTotal = (detail) => detail.trends.dpk.points;
const breakdown = (id) => (detail) => detail.dpkBreakdown[id]?.points ?? [];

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

function getMetric(alertId) {
  return alertId.split("-")[0];
}

function worstLevel(alerts, metric) {
  return alerts
    .filter((alert) => alert.metric === metric)
    .reduce((worst, alert) => (getStatus(alert.level).rank > getStatus(worst).rank ? alert.level : worst), "normal");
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

function realChart(details, pick) {
  const periods = {};
  for (const id of PERIOD_IDS) {
    const points = pick(details[id]).map((point) => ({ ...point, anomaly: Boolean(point.anomaly) }));
    periods[id] = { axis: niceAxis(points.map((point) => point.value)), points };
  }
  return { unit: "rupiah", target: null, periods };
}

function placeholderChart(source, datesByPeriod, scale) {
  const isRupiah = source.unit === "rupiah";
  const factor = isRupiah ? scale : 1;
  const target = source.target == null ? null : source.target * factor;
  const periods = {};
  for (const id of PERIOD_IDS) {
    const points = resample(source.values[id].map((value) => value * factor), datesByPeriod[id]);
    const values = points.map((point) => point.value).concat(target == null ? [] : [target]);
    periods[id] = { axis: isRupiah ? niceAxis(values) : source.axis[id], points };
  }
  return { unit: source.unit, target, periods };
}

function mapValues(object, transform) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value)]));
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

function toRatios(ratios, hasLoans) {
  return ratios.map(({ needsLoans, ...ratio }) => ({
    ...ratio,
    value: null,
    change: null,
    note: needsLoans && !hasLoans ? NO_LOANS_NOTE : PENDING_NOTE,
  }));
}

export function toUkoDashboard(details, placeholder = UKO_PLACEHOLDER) {
  const base = details["7d"];
  const alerts = toAlerts(base.alerts);
  const dataDate = base.uko.dataAsOf.slice(0, 10);
  const type = getUnitType(base.uko.name);
  const hasLoans = type !== "KANTOR KAS";
  const datesByPeriod = Object.fromEntries(PERIOD_IDS.map((id) => [id, dpkTotal(details[id]).map((point) => point.date)]));
  const dpkKpi = (id) => details[id].kpis.find((kpi) => kpi.id === "dpk");
  const { totalOs, ckpn } = placeholder.kpis;
  const scale = dpkKpi("7d").value / placeholder.referenceDpk;
  const scaleChart = (source) => placeholderChart(source, datesByPeriod, scale);

  return {
    unit: {
      code: base.uko.code,
      name: base.uko.name,
      type,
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
        value: dpkKpi("7d").value,
        target: dpkKpi("7d").target ?? null,
        status: worstLevel(alerts, "dpk"),
        change: Object.fromEntries(PERIOD_IDS.map((id) => [id, dpkKpi(id).change])),
      },
      totalOs: {
        ...totalOs,
        value: totalOs.value * scale,
        target: totalOs.target * scale,
        status: worstLevel(alerts, "kredit"),
        risks: totalOs.risks.map(({ metric, ...risk }) => ({ ...risk, value: null, status: worstLevel(alerts, metric) })),
      },
      ckpn: {
        ...ckpn,
        value: ckpn.value * scale,
        change: ckpn.change * scale,
        sinceLabel: `Total sejak 1 Jan ${dataDate.slice(0, 4)}`,
      },
    },
    charts: {
      dpk: mapValues(DPK_SOURCES, (products) => mapValues(products, (pick) => realChart(details, pick))),
      loan: mapValues(placeholder.charts.loan, scaleChart),
      risk: Object.fromEntries(totalOs.risks.map((risk) => [risk.id, null])),
      ckpn: scaleChart(placeholder.charts.ckpn),
    },
    ratios: toRatios(placeholder.ratios, hasLoans),
    ratiosAsOf: dataDate,
  };
}

export function toConditionSummary(detail) {
  const alerts = toAlerts(detail.alerts);
  const hasLoans = getUnitType(detail.uko.name) !== "KANTOR KAS";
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
