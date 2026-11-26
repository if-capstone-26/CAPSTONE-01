import { ChevronRight } from "lucide-react";
import { describeCluster } from "./clusterText";

function joinNames(names) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")}, dan ${names.at(-1)}`;
}

export default function ClusterAreaDetail({ cluster, areas, onSelectArea }) {
  const byCode = new Map(areas.map((area) => [area.code, area]));
  const emptyAreas = areas.filter((area) => !cluster.areas.some((item) => item.code === area.code)).map((area) => area.name);

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-base font-semibold text-slate-900">{cluster.label}</h3>
        <span className="text-sm text-slate-500">
          {cluster.count} unit kerja di {cluster.areas.length} area
        </span>
      </div>
      <ul className="space-y-0.5 text-xs text-slate-600">
        {describeCluster(cluster.anomalies).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <ul className="space-y-2">
        {cluster.areas.map((item) => (
          <li key={item.code}>
            <ClusterAreaRow item={item} area={byCode.get(item.code)} onSelect={onSelectArea} />
          </li>
        ))}
      </ul>
      {emptyAreas.length > 0 && (
        <p className="text-xs text-slate-500">Tidak ada unit kerja di klaster ini pada {joinNames(emptyAreas)}.</p>
      )}
    </div>
  );
}

function ClusterAreaRow({ item, area, onSelect }) {
  const unitCount = area?.totals.unitCount;

  return (
    <button
      type="button"
      onClick={() => onSelect(area ?? { code: item.code })}
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-left hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
    >
      <span className="w-70 shrink-0">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">Area</span>
        <span className="mt-0.5 block text-sm font-semibold text-bri-navy">{area?.name ?? item.name}</span>
      </span>
      <span className="min-w-0 flex-1 text-sm text-slate-700">
        {unitCount ? `${item.count} dari ${unitCount} unit kerja di area ini` : `${item.count} unit kerja`}
      </span>
      <span className="flex items-center gap-1 text-xs font-medium text-bri-nusantara">
        Lihat dashboard area
        <ChevronRight size={16} aria-hidden="true" />
      </span>
    </button>
  );
}
