import { getStatus } from "../../utils/status";

function CountBadge({ level, count }) {
  const status = getStatus(level);
  const Icon = status.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${status.badge}`}>
      <Icon size={12} aria-hidden="true" />
      {count} {status.label}
    </span>
  );
}

export default function UnitStatusCounts({ unitStatus }) {
  const flagged = unitStatus.kritis + unitStatus.peringatan;
  return (
    <div>
      {flagged > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {unitStatus.kritis > 0 && <CountBadge level="kritis" count={unitStatus.kritis} />}
          {unitStatus.peringatan > 0 && <CountBadge level="peringatan" count={unitStatus.peringatan} />}
        </div>
      )}
      <p className="mt-1 text-xs text-slate-500">
        {flagged > 0 ? `${flagged} dari ${unitStatus.total} unit perlu perhatian` : "Semua unit kerja Normal"}
      </p>
    </div>
  );
}
