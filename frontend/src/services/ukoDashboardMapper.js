import { formatDateRange, formatMonthName } from "../utils/format";
import { niceAxis } from "../utils/series";
import { isActionable, sortByStatus } from "../utils/status";
import {
  breakdown,
  dpkNwsTotal,
  dpkTotal,
  getDpkKpi,
  getKpi,
  getUnitType,
  getUpdatedAt,
  hasLending,
  nextDay,
  riskLevel,
  toAlerts,
  toLevel,
  worstLevel,
} from "./ukoDetail";

export const PERIOD_IDS = ["7d", "mtd", "ytd"];

const COMPARE_LABEL = {
  "7d": () => "perubahan dalam 7 hari",
  mtd: (lastDate) => `vs akhir ${formatMonthName(previousMonth(lastDate))}`,
  ytd: (lastDate) => `vs akhir Desember ${Number(lastDate.slice(0, 4)) - 1}`,
};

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
    Total: dpkNwsTotal,
    Tabungan: breakdown("tabungan"),
    Giro: breakdown("giro-nws"),
    Deposito: breakdown("deposito-nws"),
    CASA: breakdown("casa-nws"),
  },
};

const DPK_FORECAST_IDS = {
  IWS: { Total: "dpk", Tabungan: "tabungan", Giro: "giro-iws", Deposito: "deposito-iws", CASA: "casa-iws" },
  NWS: { Total: "dpk-nws", Tabungan: "tabungan", Giro: "giro-nws", Deposito: "deposito-nws", CASA: "casa-nws" },
};

const LOAN_FORECAST_IDS = { total: "kredit", mikro: "os-mikro", small: "os-small", medium: "os-medium", konsumer: "os-konsumer" };

function previousMonth(date) {
  const [year, month] = date.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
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

/** The t+1 forecast for a daily period, only when it is the day right after the period's last point. */
function forecastFor(periodId, points, forecast) {
  if (!forecast || periodId === "ytd" || !points.length) return null;
  return forecast.date === nextDay(points.at(-1).date) ? forecast : null;
}

/** Builds a per-period chart from real points; the axis also fits the target line and the forecast range. */
function realChart(details, pick, { unit = "rupiah", target = null, forecastId = null } = {}) {
  const stored = forecastId ? details["7d"].forecasts?.[forecastId] : null;
  const periods = {};
  for (const id of PERIOD_IDS) {
    const points = pick(details[id]).map((point) => ({ ...point, anomaly: Boolean(point.anomaly) }));
    const forecast = forecastFor(id, points, stored);
    const values = points
      .map((point) => point.value)
      .concat(target == null ? [] : [target])
      .concat(forecast ? [forecast.lower, forecast.upper] : []);
    periods[id] = { axis: niceAxis(values), points, forecast };
  }
  return { unit, target, periods };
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
  return Object.fromEntries(
    active.map(({ id, label }) => [label, realChart(details, loanSegment(id), { forecastId: LOAN_FORECAST_IDS[id] })])
  );
}

function toRiskCharts(details) {
  const base = details["7d"];
  return Object.fromEntries(
    RISKS.map(({ id, metric }) => [
      id,
      realChart(details, trend(metric), { unit: "percent", target: getKpi(base, metric).targetMax, forecastId: metric }),
    ])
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
  const dpkKpi = getDpkKpi(base);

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
      level: toLevel(base.status.level),
      activeAlerts: base.status.activeAlerts,
    },
    alerts,
    periods: toPeriods(details),
    kpis: {
      dpk: {
        value: dpkKpi.value,
        target: dpkKpi.target ?? null,
        status: worstLevel(alerts, "dpk"),
        change: perPeriod(details, (detail) => getDpkKpi(detail).change),
      },
      ...(hasLoans ? toLoanKpis(details, alerts, dataDate) : {}),
    },
    charts: {
      dpk: Object.fromEntries(
        Object.entries(DPK_SOURCES).map(([jenis, products]) => [
          jenis,
          Object.fromEntries(
            Object.entries(products).map(([product, pick]) => [
              product,
              realChart(details, pick, { forecastId: DPK_FORECAST_IDS[jenis][product] }),
            ])
          ),
        ])
      ),
      loan: hasLoans ? toLoanCharts(details) : {},
      risk: hasLoans ? toRiskCharts(details) : {},
      ckpn: hasLoans ? realChart(details, trend("ckpn"), { forecastId: "ckpn" }) : null,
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
