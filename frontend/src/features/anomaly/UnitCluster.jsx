import { Info } from "lucide-react";
import { ErrorRetry, SkeletonLines } from "../../components/common/AsyncState";
import Panel from "../../components/common/Panel";
import useAsync from "../../hooks/useAsync";
import { getUkoCluster } from "../../services/anomalyClusterService";
import { formatDate } from "../../utils/format";
import { describeMetrics, getUrgency } from "./clusterText";

export default function UnitCluster({ unitCode }) {
  const result = useAsync(() => getUkoCluster(unitCode), `uko-cluster:${unitCode}`);
  const data = result.data;
  const status = result.state === "error" ? result.error?.status : null;
  if (status === 403) return null;

  const missing = status === 404 || (data && !data.cluster);
  const failed = result.state === "error" && status !== 404;

  return (
    <Panel title="Klaster anomali" meta={data?.cluster ? `Hasil klaster posisi ${formatDate(data.asOf)}` : undefined}>
      {result.state === "loading" && <SkeletonLines widths={["25%", "60%", "100%", "80%"]} />}
      {missing && <p className="text-sm text-slate-600">Hasil klaster anomali untuk unit ini belum tersedia.</p>}
      {failed && <ErrorRetry message="Klaster anomali belum bisa dimuat." onRetry={result.reload} />}
      {data?.cluster && <ClusterInfo cluster={data.cluster} urgency={data.urgency} anomalies={data.anomalies} />}
    </Panel>
  );
}

function ClusterInfo({ cluster, urgency: unitUrgency, anomalies }) {
  const urgency = getUrgency(unitUrgency);
  const lines = describeMetrics(anomalies);
  const mildInNormal = cluster.urgency === "info" && lines.length > 0;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <span className="flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${urgency.dot}`} aria-hidden="true" />
          <span className={`text-xs font-medium ${urgency.text}`}>{urgency.label}</span>
        </span>
        <p className="text-base font-semibold text-slate-900">{cluster.label}</p>
        {mildInNormal && (
          <p className="text-xs text-slate-600">Unit ini masuk klaster {cluster.label}, tetapi ada metrik yang sedikit menyimpang.</p>
        )}
      </div>
      {lines.length ? (
        <div>
          <p className="text-xs font-medium text-slate-700">Metrik yang menyimpang di unit ini</p>
          <ul className="mt-0.5 text-xs text-slate-600">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-slate-600">Tidak ada metrik yang menyimpang dibanding unit kerja lain.</p>
      )}
      <p className="flex gap-2 text-xs text-slate-500">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        Klaster mengelompokkan unit kerja yang pola metriknya mirip dibanding seluruh unit kerja. Hasilnya terpisah dari status EWS.
      </p>
    </div>
  );
}
