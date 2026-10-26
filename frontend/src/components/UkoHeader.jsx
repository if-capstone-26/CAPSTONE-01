import { CircleCheck } from "lucide-react";
import { formatDateTime } from "../utils/format";
import { getSeverity, getWorstSeverity, isActionable } from "../utils/severity";

export default function UkoHeader({ uko, status, alerts, onStatusClick }) {
  const worst = getWorstSeverity(alerts);
  const count = alerts.filter(isActionable).length;
  const tone = worst ? getSeverity(worst) : null;
  const Icon = tone ? tone.icon : CircleCheck;
  const badgeClass = tone ? tone.badge : "bg-green-100 text-green-800";
  const label = tone ? tone.label : status.label;

  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-blue-900">{uko.name}</h1>
        <p className="text-sm text-slate-600">
          {uko.code} · {uko.area}, {uko.region}
        </p>
        <p className="text-sm text-slate-600">
          Data per {formatDateTime(uko.dataAsOf)}
        </p>
      </div>

      <div className="text-right">
        <button
          type="button"
          onClick={onStatusClick}
          disabled={!count}
          aria-haspopup="dialog"
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 enabled:hover:brightness-95 disabled:cursor-default ${badgeClass}`}
        >
          <Icon size={16} aria-hidden="true" />
          <span className="sr-only">Status EWS: </span>
          {label}
        </button>
        <p className="mt-1 text-xs text-slate-600">
          {count ? `${count} peringatan aktif` : "Tidak ada peringatan aktif"}
        </p>
      </div>
    </div>
  );
}
