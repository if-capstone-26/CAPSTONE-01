import { useState } from "react";
import { URGENCY_ORDER } from "../../services/anomalyClusterMapper";
import ClusterCard from "./ClusterCard";
import { getUrgency } from "./clusterText";

export default function ClusterOverview({ data, renderDetail }) {
  const [selectedId, setSelectedId] = useState(null);
  const filled = data.clusters.filter((cluster) => cluster.count > 0);
  const selected = filled.find((cluster) => cluster.id === selectedId) ?? filled[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold text-slate-900">{data.unitCount} unit kerja:</span>
        {URGENCY_ORDER.map((urgency) => (
          <span key={urgency} className="flex items-center gap-1.5 text-slate-700">
            <span className={`size-2 rounded-full ${getUrgency(urgency).dot}`} aria-hidden="true" />
            {data.counts[urgency]} {getUrgency(urgency).label.toLowerCase()}
          </span>
        ))}
      </div>
      <div
        role="group"
        aria-label="Pilih klaster"
        className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]"
      >
        {data.clusters.map((cluster) => (
          <ClusterCard key={cluster.id} cluster={cluster} selected={cluster.id === selected?.id} onSelect={setSelectedId} />
        ))}
      </div>
      {selected && renderDetail(selected)}
    </div>
  );
}
