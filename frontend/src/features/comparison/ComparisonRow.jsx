import ChangeText from "../../components/common/ChangeText";
import { formatPercent, formatMonthYear, formatPercentFlexible, formatRupiah, formatSignedChange, getAchievement } from "../../utils/format";
import { getStatus } from "../../utils/status";
import { MOVE_TEXT, getChangeMove } from "../../utils/trend";
import { achievementTone } from "../area/metricText";
import { GROWTH_PERIODS } from "./comparisonMetrics";

const BAR = "rounded-sm bg-bri-cakrawala";
const PREVIOUS_BAR = "rounded-sm bg-slate-300";

function widthOf(value, scale) {
  return `${Math.min(100, Math.max(0, (value / scale) * 100))}%`;
}

export default function ComparisonRow({ entry, metric, scale, dataDate, onSelect }) {
  const item = entry.totals[metric.id];
  const content = (
    <span className="grid grid-cols-[200px_minmax(0,1fr)_280px] items-center gap-4">
      <span className="text-sm font-semibold text-bri-navy">{entry.name}</span>
      <Bars item={item} metric={metric} scale={scale} />
      <ValueText item={item} metric={metric} dataDate={dataDate} />
    </span>
  );
  if (!onSelect) return <div className="px-2 py-1">{content}</div>;
  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className="block w-full rounded-md px-2 py-1 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
    >
      {content}
    </button>
  );
}

function Bars({ item, metric, scale }) {
  if (!item || item.value == null) return <span className="h-3.5 rounded-sm bg-slate-100" aria-hidden="true" />;
  if (metric.kind === "ckpn") {
    return (
      <span className="flex flex-col gap-1" aria-hidden="true">
        <span className={`h-3.5 ${BAR}`} style={{ width: widthOf(item.value, scale) }} />
        <span className={`h-2 ${PREVIOUS_BAR}`} style={{ width: widthOf(item.value - item.change, scale) }} />
      </span>
    );
  }
  const marker = metric.kind === "risk" ? item.max : item.target;
  return (
    <span className="relative flex h-6 items-center" aria-hidden="true">
      <span className={`h-3.5 ${BAR}`} style={{ width: widthOf(item.value, scale) }} />
      {marker != null && (
        <span className="absolute top-0 h-6 w-0.5 -translate-x-1/2 bg-slate-800" style={{ left: widthOf(marker, scale) }} />
      )}
    </span>
  );
}

function ValueText({ item, metric, dataDate }) {
  if (!item || item.value == null) {
    return (
      <span className="text-sm">
        <span className="block font-semibold text-slate-400">—</span>
        <span className="block text-xs text-slate-500">Menunggu data</span>
      </span>
    );
  }
  if (metric.kind === "ckpn") {
    return (
      <span className="text-sm">
        <span className="block font-semibold text-slate-900">{formatRupiah(item.value, { jtDigits: 1 })}</span>
        <ChangeText
          change={item.change}
          label={formatRupiah(Math.abs(item.change), { jtDigits: 1 })}
          suffix="vs tahun lalu"
          higherIsBetter={false}
          className="text-xs"
        />
      </span>
    );
  }
  if (metric.kind === "risk") return <RiskText item={item} />;
  return <TargetText item={item} dataDate={dataDate} />;
}

function riskPosition(item) {
  if (item.value > item.max) return "di atas";
  if (item.value < item.max) return "di bawah";
  return "tepat di";
}

function RiskText({ item }) {
  const over = item.value > item.max;
  const tone = over ? getStatus("kritis").text : "text-slate-500";
  return (
    <span className="text-sm">
      <span className={`block font-semibold ${over ? tone : "text-slate-900"}`}>{formatPercent(item.value)}</span>
      <span className={`block text-xs ${tone}`}>
        {riskPosition(item)} batas maks {formatPercentFlexible(item.max)}
      </span>
      <GrowthLine growth={item.growth} unit="pp" higherIsBetter={false} />
    </span>
  );
}

function TargetText({ item, dataDate }) {
  const achievement = getAchievement(item.value, item.target);
  return (
    <span className="text-sm">
      <span className="block font-semibold text-slate-900">{formatRupiah(item.value)}</span>
      {achievement == null ? (
        <span className="block text-xs text-slate-500">Target belum tersedia</span>
      ) : (
        <span className="block text-xs text-slate-500">
          <span className={achievementTone(achievement)}>{formatPercent(achievement)}</span> dari target {targetPeriod(dataDate)}{formatRupiah(item.target)}
        </span>
      )}
      <GrowthLine growth={item.growth} unit="percent" higherIsBetter />
    </span>
  );
}

/** "Desember 2026: " for the RKAP month of the data date, empty without one. */
function targetPeriod(dataDate) {
  return dataDate ? `${formatMonthYear(dataDate)}: ` : "";
}

/** Change per period under a row: percent for balances, percentage points for KOL2/NPL. */
function GrowthLine({ growth, unit, higherIsBetter }) {
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
      {GROWTH_PERIODS.map(({ id, label }) => {
        const change = growth?.[id] ?? null;
        const tone = change == null ? "" : MOVE_TEXT[getChangeMove(change, higherIsBetter)];
        return (
          <span key={id}>
            {label} <span className={`font-medium ${tone}`}>{formatSignedChange(change, unit)}</span>
          </span>
        );
      })}
    </span>
  );
}

export function ComparisonLegend({ metric, dataDate, showMarker }) {
  const year = Number(dataDate?.slice(0, 4));
  const items =
    metric.kind === "ckpn"
      ? [
          { label: year ? `Sejak 1 Jan ${year}` : "Tahun ini", swatch: `h-2.5 w-3.5 ${BAR}` },
          { label: year ? `Periode sama ${year - 1}` : "Tahun lalu", swatch: `h-2.5 w-3.5 ${PREVIOUS_BAR}` },
        ]
      : [
          { label: metric.kind === "risk" ? `Nilai ${metric.label}` : "Realisasi", swatch: `h-2.5 w-3.5 ${BAR}` },
          showMarker && { label: metric.kind === "risk" ? "Batas maks" : `Target RKAP ${formatMonthYear(dataDate)}`.trim(), swatch: "h-3 w-0.5 bg-slate-800" },
        ].filter(Boolean);
  return (
    <ul className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={item.swatch} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
