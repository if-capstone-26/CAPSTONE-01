import { MOVE, MOVE_STROKE } from "../../utils/trend";

export default function ChartLegend({ moves, hasTarget, targetLabel, hasForecast = false, forecastColor, single }) {
  const forecastItem = hasForecast && <ForecastLegend color={forecastColor} />;
  if (single) {
    return (
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
        <LegendLine color={single.color} label={single.label} />
        {forecastItem}
      </ul>
    );
  }
  const hasSame = moves.some((move) => move === MOVE.same);
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
      <LegendLine color={MOVE_STROKE.better} label="Membaik" />
      <LegendLine color={MOVE_STROKE.worse} label="Memburuk" />
      {hasSame && <LegendLine color={MOVE_STROKE.same} label="Tetap" />}
      <li className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-slate-800 bg-white" aria-hidden="true" />
        Di luar kebiasaan
      </li>
      {hasTarget && (
        <li className="flex items-center gap-2">
          <span className="w-5 border-t border-dashed border-slate-400" aria-hidden="true" />
          {targetLabel}
        </li>
      )}
      {forecastItem}
    </ul>
  );
}

function LegendLine({ color, label }) {
  return (
    <li className="flex items-center gap-2">
      <span className="h-0.5 w-5 rounded" style={{ backgroundColor: color }} aria-hidden="true" />
      {label}
    </li>
  );
}

/** Legend entry for the dashed t+1 forecast and its shaded 80% range. */
function ForecastLegend({ color }) {
  return (
    <li className="flex items-center gap-2">
      <span className="relative flex h-3 w-5 items-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-sm opacity-15" style={{ backgroundColor: color }} />
        <span className="relative w-full border-t-2 border-dashed" style={{ borderColor: color }} />
      </span>
      Prediksi t+1 (rentang 80%)
    </li>
  );
}
