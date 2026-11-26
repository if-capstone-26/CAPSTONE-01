import { ChevronRight } from "lucide-react";
import { describeCluster, metricLabel } from "./clusterText";

export default function ClusterDetail({ cluster, onSelectUnit }) {
  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-base font-semibold text-slate-900">{cluster.label}</h3>
        <span className="text-sm text-slate-500">{cluster.units.length} unit kerja</span>
      </div>
      <ul className="space-y-0.5 text-xs text-slate-600">
        {describeCluster(cluster.anomalies).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <ul className="space-y-2">
        {cluster.units.map((unit) => (
          <li key={unit.code}>
            <ClusterUnitRow unit={unit} onSelect={onSelectUnit} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClusterUnitRow({ unit, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(unit)}
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-left hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
    >
      <span className="w-70 shrink-0">
        <span className="flex items-center gap-2 text-xs">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">{unit.typeLabel}</span>
          <span className="text-slate-500">{unit.code}</span>
        </span>
        <span className="mt-0.5 block text-sm font-semibold text-bri-navy">{unit.name}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {unit.anomalies.length ? (
          unit.anomalies.map((id) => (
            <span key={id} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {metricLabel(id)}
            </span>
          ))
        ) : (
          <span className="text-xs text-slate-500">Tidak ada metrik yang menyimpang</span>
        )}
      </span>
      <span className="flex items-center gap-1 text-xs font-medium text-bri-nusantara">
        Lihat detail unit
        <ChevronRight size={16} aria-hidden="true" />
      </span>
    </button>
  );
}
