import StatusBadge from "../../components/common/StatusBadge";
import { formatDate, formatDateTime } from "../../utils/format";
import { isActionable } from "../../utils/status";

export default function UkoHeader({ unit, status }) {
  const hasAlerts = isActionable(status.level) && status.activeAlerts > 0;
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-bold text-bri-navy">{unit.name}</h1>
        <p className="text-sm text-slate-600">
          {unit.code} · {unit.area}, {unit.region}
        </p>
        <p className="text-sm text-slate-600">
          Data {formatDate(unit.dataDate)} · Diperbarui {formatDateTime(unit.updatedAt)}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <StatusBadge level={status.level} />
        <span className="text-xs text-slate-500">
          {hasAlerts ? `${status.activeAlerts} peringatan aktif` : "Tidak ada peringatan aktif"}
        </span>
      </div>
    </div>
  );
}
