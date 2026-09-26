import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

export default function TrendChart({ trend, rangeLabel }) {
  const chartData = trend.points.map((point) => ({
    ...point,
    label: formatShortDate(point.date),
  }));
  const formatValue = (value) => formatKpiValue(value, trend.unit);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-blue-900">{trend.title}</h2>
        <span className="text-sm text-slate-500">{rangeLabel}</span>
      </div>

      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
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
            />
            <Tooltip
              formatter={(value) => [formatValue(value), "Nilai"]}
              cursor={{ fill: "#f1f5f9" }}
            />
            <ReferenceLine
              y={trend.target}
              stroke={COLORS.target}
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
            />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={120}>
              {chartData.map((point) => (
                <Cell
                  key={point.date}
                  fill={point.anomaly ? COLORS.anomaly : COLORS.normal}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex flex-wrap gap-5 text-xs text-slate-600">
        <LegendItem swatch="h-3 w-3 rounded-sm bg-blue-700" label="Realisasi harian" />
        <LegendItem swatch="h-3 w-3 rounded-sm bg-red-600" label="Di luar kebiasaan" />
        <LegendItem
          swatch="h-0 w-5 border-t-2 border-dashed border-slate-400"
          label="Target harian"
        />
      </div>
    </section>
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