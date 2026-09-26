import { TriangleAlert } from "lucide-react";
import { formatDateTime } from "../utils/format";

const statusClasses = {
  normal: "bg-green-100 text-green-800",
  warning: "bg-amber-100 text-amber-800",
  critical: "bg-red-100 text-red-800",
};

export default function UkoHeader({ uko, status }) {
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
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${statusClasses[status.level]}`}
        >
          {status.level !== "normal" && <TriangleAlert size={16} />}
          {status.label}
        </span>
        <p className="mt-1 text-xs text-slate-600">
          {status.activeAlerts} peringatan aktif
        </p>
      </div>
    </div>
  );
}