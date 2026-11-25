import { getUrgency } from "./clusterText";

export default function ClusterCard({ cluster, selected, onSelect }) {
  const urgency = getUrgency(cluster.urgency);
  const empty = cluster.units.length === 0;
  const frame = selected
    ? "border-bri-nusantara bg-blue-50 ring-1 ring-bri-nusantara"
    : "border-slate-200 bg-white hover:border-slate-300";

  return (
    <button
      type="button"
      onClick={() => onSelect(cluster.id)}
      disabled={empty}
      aria-pressed={selected}
      className={`flex flex-col overflow-hidden rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara disabled:cursor-default disabled:hover:border-slate-200 ${frame}`}
    >
      <span className={`h-1 w-full ${empty ? "bg-slate-200" : urgency.bar}`} aria-hidden="true" />
      <span className="flex flex-1 flex-col gap-1.5 p-3">
        <span className="flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${empty ? "bg-slate-300" : urgency.dot}`} aria-hidden="true" />
          <span className={`text-xs font-medium ${empty ? "text-slate-400" : urgency.text}`}>{urgency.label}</span>
        </span>
        <span className={`min-h-15 text-sm font-semibold ${empty ? "text-slate-400" : "text-slate-900"}`}>{cluster.label}</span>
        <span className="mt-auto flex items-baseline gap-1">
          <span className={`text-xl font-semibold ${empty ? "text-slate-400" : "text-slate-900"}`}>{cluster.units.length}</span>
          <span className={`text-xs ${empty ? "text-slate-400" : "text-slate-500"}`}>unit kerja</span>
        </span>
      </span>
    </button>
  );
}
