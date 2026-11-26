import { MONTHLY_PERIODS } from "../../services/ukoDashboardMapper";
import { formatPercentFlexible, formatPointLabel, formatRupiah } from "../../utils/format";

const PERIOD_WORD = {
  dtd: "7 hari",
  mtd: "bulan berjalan",
  mom: "6 bulan terakhir",
  ytd: "tahun berjalan",
  yoy: "13 bulan terakhir",
};
const CKPN_COLOR = "#307fe2";

export const DPK_PRODUCTS = ["Total", "Tabungan", "Giro", "Deposito", "CASA"];
export const RISK_METRICS = ["KOL2", "NPL"];

function dpkTitle(product, jenis, withJenis) {
  const suffix = withJenis ? ` ${jenis}` : "";
  if (product === "Total") return `DPK${suffix}`;
  if (product === "Tabungan") return "Tabungan";
  return `${product}${suffix}`;
}

function loanTitle(sub) {
  if (sub === "Total") return "Total OS";
  if (RISK_METRICS.includes(sub)) return `rasio ${sub}`;
  return `OS ${sub}`;
}

const rupiahTick = (value) => formatRupiah(value);
const percentTick = (value) => formatPercentFlexible(value);

export function buildTrend({ charts, periodId, selection, hasCorporateFunds }) {
  const word = PERIOD_WORD[periodId];

  if (selection.metric === "loan") {
    const sub = selection.loanSub;
    const isRisk = RISK_METRICS.includes(sub);
    const source = isRisk ? charts.risk[sub] : charts.loan[sub];
    return finish(source, periodId, {
      title: `Pergerakan ${loanTitle(sub)} ${word}`,
      higherIsBetter: !isRisk,
      targetLabel: isRisk ? "Batas maks" : "Target RKAP",
      formatTick: isRisk ? percentTick : rupiahTick,
      formatValue: isRisk ? percentTick : (value) => formatRupiah(value, { mDigits: 3 }),
    });
  }

  if (selection.metric === "ckpn") {
    return finish(charts.ckpn, periodId, {
      title: `Pergerakan CKPN ${word}`,
      higherIsBetter: false,
      color: CKPN_COLOR,
      singleLegendLabel: MONTHLY_PERIODS.has(periodId) ? "Realisasi bulanan" : "Realisasi harian",
      formatTick: rupiahTick,
      formatValue: (value) => formatRupiah(value, { mDigits: 3, jtDigits: 1 }),
    });
  }

  const jenisKey = hasCorporateFunds ? selection.jenis : Object.keys(charts.dpk)[0];
  const showJenis = hasCorporateFunds && selection.product !== "Tabungan";
  return finish(charts.dpk[jenisKey][selection.product], periodId, {
    title: `Pergerakan ${dpkTitle(selection.product, selection.jenis, showJenis)} ${word}`,
    higherIsBetter: true,
    targetLabel: "Target RKAP",
    formatTick: rupiahTick,
    formatValue: (value) => formatRupiah(value, { mDigits: 3 }),
    showJenisToggle: showJenis,
  });
}

function pointLabel(points) {
  const spansYears = points.length > 0 && points[0].date.slice(0, 4) !== points.at(-1).date.slice(0, 4);
  return (point, index) => {
    const label = formatPointLabel(point.date);
    const monthly = point.date.length === 7;
    const marksYear = spansYears && monthly && (index === 0 || point.date.endsWith("-01"));
    return marksYear ? `${label} ${point.date.slice(0, 4)}` : label;
  };
}

function finish(source, periodId, config) {
  const slice = source?.periods[periodId];
  if (!slice) return { ...config, target: null, axis: null, points: [], forecast: null };
  const labelOf = pointLabel(slice.points);
  return {
    ...config,
    target: source.target ?? null,
    axis: slice.axis,
    points: slice.points.map((point, index) => ({ ...point, label: labelOf(point, index) })),
    forecast: slice.forecast ? { ...slice.forecast, label: formatPointLabel(slice.forecast.date) } : null,
  };
}

export function getLoanChips(charts) {
  return { segments: Object.keys(charts.loan), risks: Object.keys(charts.risk) };
}
