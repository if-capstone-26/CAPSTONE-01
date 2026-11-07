import { formatDate, formatDateTime } from "../../utils/format";

export default function AreaHeader({ area, unitCount }) {
  return (
    <div>
      <h1 className="text-xl font-bold text-bri-navy">{area.name}</h1>
      <p className="text-sm text-slate-600">
        {area.region} · {unitCount} unit kerja
      </p>
      {area.dataDate && (
        <p className="text-sm text-slate-600">
          Data {formatDate(area.dataDate)} · Diperbarui {formatDateTime(area.updatedAt)}
        </p>
      )}
    </div>
  );
}
