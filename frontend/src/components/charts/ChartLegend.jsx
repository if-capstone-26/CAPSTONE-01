import { MOVE, MOVE_STROKE } from "../../utils/trend";

export default function ChartLegend({ moves, hasTarget, targetLabel, single }) {
  if (single) {
    return (
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
        <LegendLine color={single.color} label={single.label} />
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
