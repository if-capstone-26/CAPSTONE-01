import { X } from "lucide-react";
import { formatDate } from "../../utils/format";
import { getStatus, isActionable, sortByStatus } from "../../utils/status";
import { alertHeadline } from "./metricText";

export default function AreaAlertPanel({ units, dataDate, currentCode, onClose, onSelectUnit }) {
  const flagged = sortByStatus(units.filter((unit) => isActionable(unit.status)), (unit) => unit.status);
  const normalCount = units.length - flagged.length;

  function select(unit) {
    onSelectUnit(unit);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-labelledby="area-alert-title"
      className="absolute right-0 top-full z-30 mt-2 w-[380px] rounded-xl border border-slate-200 bg-white text-left text-slate-800 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 id="area-alert-title" className="text-base font-semibold text-bri-navy">
            Peringatan EWS
          </h2>
          <p className="text-sm text-slate-500">
            {flagged.length} dari {units.length} unit kerja{dataDate ? ` · Data ${formatDate(dataDate)}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup peringatan EWS"
          className="rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-bri-nusantara"
        >
          <X size={18} />
        </button>
      </div>
      {flagged.length > 0 ? (
        <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
          {flagged.map((unit) => (
            <li key={unit.code}>
              <AlertRow unit={unit} isCurrent={unit.code === currentCode} onSelect={onSelectUnit ? () => select(unit) : null} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-slate-600">Tidak ada unit kerja dengan peringatan aktif.</p>
      )}
      {flagged.length > 0 && normalCount > 0 && (
        <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">{normalCount} unit kerja lainnya berstatus Normal.</p>
      )}
    </div>
  );
}

function AlertRow({ unit, isCurrent, onSelect }) {
  const status = getStatus(unit.status);
  const headline = alertHeadline(unit);
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${status.badge}`}>{status.label}</span>
        <span className="text-sm font-semibold text-slate-800">{unit.name}</span>
        <span className="text-xs text-slate-500">{unit.code}</span>
        {isCurrent && <span className="text-xs font-medium text-bri-nusantara">· sedang dibuka</span>}
      </span>
      <span className={`mt-1 block text-sm ${status.text}`}>
        {headline.title}
        {headline.more > 0 ? ` · +${headline.more} peringatan lain` : ""}
      </span>
    </>
  );
  if (isCurrent) {
    return (
      <div aria-current="page" className="bg-blue-50 px-4 py-3">
        {content}
      </div>
    );
  }
  if (!onSelect) return <div className="px-4 py-3">{content}</div>;
  return (
    <button
      type="button"
      onClick={onSelect}
      className="block w-full px-4 py-3 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
    >
      {content}
    </button>
  );
}
