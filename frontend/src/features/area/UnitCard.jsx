import StatusBadge from "../../components/common/StatusBadge";
import { getStatus } from "../../utils/status";
import { NO_TARGET_TEXT, alertHeadline, describeAmount, describeRisk } from "./metricText";

export default function UnitCard({ unit, onSelect }) {
  const headline = alertHeadline(unit);
  const amounts = [
    { label: "DPK IWS", ...describeAmount(unit.dpkIws, {}) },
    { label: "DPK NWS", ...describeAmount(unit.dpkNws, {}) },
    { label: "Total OS", ...describeAmount(unit.totalOs, { emptyNote: "tanpa pinjaman", inlineEmpty: true }) },
  ];
  const risks = [
    { label: "KOL2", ...describeRisk(unit.kol2, { emptyNote: "tidak berlaku" }) },
    { label: "NPL", ...describeRisk(unit.npl, { emptyNote: "tidak berlaku" }) },
  ];
  const missingTarget = amounts.some((metric) => metric.note === NO_TARGET_TEXT);

  return (
    <article className="relative flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <span className={`h-1 ${getStatus(unit.status).bar}`} aria-hidden="true" />
      {onSelect && (
        <button
          type="button"
          onClick={() => onSelect(unit)}
          aria-label={`Lihat detail ${unit.name}`}
          className="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
        />
      )}
      <div className="pointer-events-none relative flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">{unit.typeLabel}</span>
            <span className="text-slate-500">{unit.code}</span>
          </span>
          <StatusBadge level={unit.status} size="sm" />
        </div>
        <h3 className="mt-1 text-base font-semibold text-bri-navy">{unit.name}</h3>
        <div className="mb-3 mt-3 min-h-14">
          <p className={`line-clamp-2 text-sm ${unit.alerts.length ? "text-slate-800" : "text-slate-500"}`} title={headline.title}>
            {headline.title}
          </p>
          {headline.more > 0 && <p className="text-xs text-slate-500">+{headline.more} peringatan lain</p>}
        </div>
        <div className="space-y-3 border-t border-slate-200 pt-3">
          <MetricRow metrics={amounts} />
          {missingTarget && <p className="-mt-2 text-xs text-slate-500">Target RKAP belum tersedia</p>}
          <MetricRow metrics={risks} />
        </div>
      </div>
    </article>
  );
}

function MetricRow({ metrics }) {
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
          {!metric.inline && metric.note !== NO_TARGET_TEXT && <dd className="text-xs text-slate-500">{metric.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
