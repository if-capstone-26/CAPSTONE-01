import { useState } from "react";
import { RotateCw } from "lucide-react";
import { SkeletonLines } from "../../components/common/AsyncState";
import useAsync from "../../hooks/useAsync";
import { URGENCY_ORDER } from "../../services/anomalyClusterMapper";
import { getAreaClusters } from "../../services/anomalyClusterService";
import { formatDate } from "../../utils/format";
import ClusterCard from "./ClusterCard";
import ClusterDetail from "./ClusterDetail";
import { getUrgency } from "./clusterText";

export default function AnomalyClusters({ areaCode, onSelectUnit }) {
  const result = useAsync(() => getAreaClusters(areaCode), `clusters:${areaCode}`);
  const data = result.data;

  return (
    <section aria-labelledby="klaster-anomali" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <h2 id="klaster-anomali" className="text-lg font-semibold text-bri-navy">
            Klaster anomali
          </h2>
          <p className="text-sm text-slate-600">
            Unit kerja dikelompokkan menurut metrik yang paling menyimpang dibanding unit kerja lain. Pilih klaster untuk melihat unit
            kerjanya.
          </p>
        </div>
        {data && <span className="text-xs text-slate-500">Hasil klaster posisi {formatDate(data.asOf)}</span>}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5">
        {result.state === "loading" && <SkeletonLines widths={["40%", "100%", "100%", "70%"]} lineClassName="h-4" />}
        {result.state === "error" &&
          (result.error?.status === 404 ? (
            <ClusterMessage
              title="Hasil klaster anomali belum tersedia."
              description="Unit kerja di area ini belum dikelompokkan. Coba buka lagi nanti."
            />
          ) : (
            <ClusterMessage
              title="Klaster anomali gagal dimuat."
              description="Periksa koneksi Anda, lalu coba lagi."
              onRetry={result.reload}
            />
          ))}
        {data && <ClusterOverview data={data} onSelectUnit={onSelectUnit} />}
      </div>
    </section>
  );
}

function ClusterOverview({ data, onSelectUnit }) {
  const [selectedId, setSelectedId] = useState(null);
  const filled = data.clusters.filter((cluster) => cluster.units.length > 0);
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
      <div role="group" aria-label="Pilih klaster" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        {data.clusters.map((cluster) => (
          <ClusterCard key={cluster.id} cluster={cluster} selected={cluster.id === selected?.id} onSelect={setSelectedId} />
        ))}
      </div>
      {selected && <ClusterDetail cluster={selected} onSelectUnit={onSelectUnit} />}
    </div>
  );
}

function ClusterMessage({ title, description, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center" role={onRetry ? "alert" : undefined}>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="text-sm text-slate-600">{description}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-bri-nusantara px-3 py-1.5 text-sm font-medium text-bri-nusantara hover:bg-bri-nusantara/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
        >
          <RotateCw size={14} aria-hidden="true" />
          Coba lagi
        </button>
      )}
    </div>
  );
}
