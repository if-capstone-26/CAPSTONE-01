import { formatDate, formatDateTime } from "../../utils/format";

export default function PageHeader({ title, subtitle, dataDate, updatedAt }) {
  return (
    <div>
      <h1 className="text-xl font-bold text-bri-navy">{title}</h1>
      <p className="text-sm text-slate-600">{subtitle}</p>
      {dataDate && (
        <p className="text-sm text-slate-600">
          Data {formatDate(dataDate)} · Diperbarui {formatDateTime(updatedAt)}
        </p>
      )}
    </div>
  );
}
