import { Info } from "lucide-react";
import Panel from "../../components/common/Panel";
import { getStatus, isActionable, sortByStatus } from "../../utils/status";

export default function StatusReasons({ status, alerts }) {
  const active = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  if (!isActionable(status.level) || active.length === 0) return null;

  return (
    <Panel title={`Kenapa unit ini berstatus ${getStatus(status.level).label}?`}>
      <ul className="space-y-2">
        {active.map((alert) => (
          <ReasonItem key={alert.id} alert={alert} />
        ))}
      </ul>
      <p className="mt-3 flex gap-2 text-xs text-slate-500">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        Status unit mengikuti peringatan EWS yang paling berat. Peringatan dihitung otomatis setiap hari dari data harian unit kerja.
      </p>
    </Panel>
  );
}

function ReasonItem({ alert }) {
  const status = getStatus(alert.level);
  const Icon = status.icon;
  return (
    <li className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 ${status.banner}`}>
      <span className="flex gap-3">
        <Icon size={18} className={`mt-0.5 shrink-0 ${status.text}`} aria-hidden="true" />
        <span>
          <span className={`block text-sm font-semibold ${status.bannerTitle}`}>{alert.title}</span>
          <span className={`block text-sm ${status.bannerText}`}>{alert.description}</span>
        </span>
      </span>
      <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${status.badge}`}>{status.label}</span>
    </li>
  );
}
