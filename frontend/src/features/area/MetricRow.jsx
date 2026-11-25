import { NO_TARGET_TEXT } from "./metricText";

export default function MetricRow({ metrics }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3">
      {metrics.map((metric) => (
        <div key={metric.label} className="min-w-0">
          <dt className="text-xs text-slate-500">{metric.label}</dt>
          {metric.inline ? (
            <dd className="text-xs leading-5 text-slate-500">{metric.value}</dd>
          ) : (
            <dd className={`text-sm font-semibold ${metric.muted ? "text-slate-400" : metric.tone}`}>{metric.value}</dd>
          )}
          {metric.extra ? (
            <dd className="text-xs">{metric.extra}</dd>
          ) : (
            !metric.inline && metric.note !== NO_TARGET_TEXT && <dd className="text-xs text-slate-500">{metric.note}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}
