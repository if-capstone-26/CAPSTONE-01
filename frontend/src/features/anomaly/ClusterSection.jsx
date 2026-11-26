import { useId } from "react";
import { RotateCw } from "lucide-react";
import { SkeletonLines } from "../../components/common/AsyncState";
import { formatDate } from "../../utils/format";

export default function ClusterSection({ description, missingText, result, children }) {
  const titleId = useId();
  const data = result.data;

  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-bri-navy">
            Klaster anomali
          </h2>
          <p className="text-sm text-slate-600">{description}</p>
        </div>
        {data && <span className="text-xs text-slate-500">Hasil klaster posisi {formatDate(data.asOf)}</span>}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5">
        {result.state === "loading" && <SkeletonLines widths={["40%", "100%", "100%", "70%"]} lineClassName="h-4" />}
        {result.state === "error" &&
          (result.error?.status === 404 ? (
            <ClusterMessage title="Hasil klaster anomali belum tersedia." description={missingText} />
          ) : (
            <ClusterMessage
              title="Klaster anomali gagal dimuat."
              description="Periksa koneksi Anda, lalu coba lagi."
              onRetry={result.reload}
            />
          ))}
        {data && children(data)}
      </div>
    </section>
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
