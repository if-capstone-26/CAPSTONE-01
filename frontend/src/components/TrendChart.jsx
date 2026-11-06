import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatKpiValue, formatShortDate } from "../utils/format";

const COLORS = {
  normal: "#1d4ed8",
  anomaly: "#dc2626",
  target: "#94a3b8",
};

const TOTAL_FILTER = "total";

const FILTERS = [
  { id: TOTAL_FILTER, label: "Total DPK" },
  { id: "tabungan", label: "Tabungan" },
  { id: "deposito-iws", label: "Deposito IWS" },
  { id: "deposito-nws", label: "Deposito NWS" },
  { id: "giro-iws", label: "Giro IWS" },
  { id: "giro-nws", label: "Giro NWS" },
  { id: "casa-iws", label: "CASA IWS" },
  { id: "casa-nws", label: "CASA NWS" },
];

export default function TrendChart({ trend, breakdown, rangeLabel }) {
  const [filter, setFilter] = useState(TOTAL_FILTER);
  const hasFilters = breakdown && Object.keys(breakdown).length > 0;
  const activeTrend = hasFilters && breakdown[filter] ? breakdown[filter] : trend;

  const chartData = activeTrend.points.map((point) => ({
    ...point,
    label: formatShortDate(point.date),
  }));
  const formatValue = (value) => formatKpiValue(value, activeTrend.unit);
  const hasTarget = activeTrend.target != null;

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-blue-900">{activeTrend.title}</h2>
        <span className="text-sm text-slate-500">{rangeLabel}</span>
      </div>

      {hasFilters && <FilterBar active={filter} onChange={setFilter} />}

      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: "#64748b" }}
            />
            <YAxis
              width={64}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatValue}
              tick={{ fontSize: 12, fill: "#64748b" }}
              domain={["auto", "auto"]}
            />
            <Tooltip formatter={(value) => [formatValue(value), "Nilai"]} />
            {hasTarget && (
              <ReferenceLine
                y={activeTrend.target}
                stroke={COLORS.target}
                strokeDasharray="4 4"
                ifOverflow="extendDomain"
              />
            )}
            <Line
              type="monotone"
              dataKey="value"
              stroke={COLORS.normal}
              strokeWidth={2}
              dot={<PointDot />}
              activeDot={<PointDot active />}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap gap-5 text-xs text-slate-600">
        <LegendItem swatch="h-0.5 w-5 bg-blue-700" label="Realisasi harian" />
        <LegendItem swatch="h-3 w-3 rounded-full bg-red-600" label="Di luar kebiasaan" />
        {hasTarget && (
          <LegendItem
            swatch="h-0 w-5 border-t-2 border-dashed border-slate-400"
            label="Target harian"
          />
        )}
      </div>
    </section>
  );
}

function FilterBar({ active, onChange }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Kategori DPK">
      {FILTERS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === active}
          onClick={() => onChange(id)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
            id === active
              ? "border-blue-700 bg-blue-700 text-white"
              : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function PointDot({ cx, cy, payload, active }) {
  if (cx == null || cy == null) return null;
  const color = payload.anomaly ? COLORS.anomaly : COLORS.normal;
  return (
    <circle cx={cx} cy={cy} r={active ? 6 : 4} fill={color} stroke="#fff" strokeWidth={1.5} />
  );
}

function LegendItem({ swatch, label }) {
  return (
    <span className="flex items-center gap-2">
      <span className={swatch} aria-hidden="true" />
      {label}
    </span>
  );
}
