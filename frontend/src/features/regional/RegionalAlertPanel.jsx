import { X } from "lucide-react";
import { formatDate } from "../../utils/format";
import { getStatus } from "../../utils/status";

const flaggedUnits = (area) => area.unitStatus.kritis + area.unitStatus.peringatan;

function unitStatusText({ kritis, peringatan }) {
  return [kritis > 0 && `${kritis} unit Kritis`, peringatan > 0 && `${peringatan} unit Peringatan`].filter(Boolean).join(" · ");
}

export default function RegionalAlertPanel({ areas, dataDate, currentCode, onClose, onSelectArea }) {
  const unitCount = areas.reduce((total, area) => total + area.unitStatus.total, 0);
  const flaggedCount = areas.reduce((total, area) => total + flaggedUnits(area), 0);
  const flagged = areas
    .filter((area) => flaggedUnits(area) > 0)
    .sort(
      (a, b) =>
        getStatus(b.status).rank - getStatus(a.status).rank ||
        b.unitStatus.kritis - a.unitStatus.kritis ||
        flaggedUnits(b) - flaggedUnits(a) ||
        a.name.localeCompare(b.name, "id", { numeric: true })
    );

  function select(area) {
    onSelectArea(area);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-labelledby="regional-alert-title"
      className="absolute right-0 top-full z-30 mt-2 w-[380px] rounded-xl border border-slate-200 bg-white text-left text-slate-800 shadow-lg"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 id="regional-alert-title" className="text-base font-semibold text-bri-navy">
            Peringatan EWS
          </h2>
          <p className="text-sm text-slate-500">
            {flaggedCount} dari {unitCount} unit kerja{dataDate ? ` · Data ${formatDate(dataDate)}` : ""}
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
          {flagged.map((area) => (
            <li key={area.code}>
              <AreaAlertRow area={area} isCurrent={area.code === currentCode} onSelect={() => select(area)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-4 text-sm text-slate-600">Tidak ada unit kerja dengan peringatan aktif.</p>
      )}
      {flagged.length > 0 && unitCount > flaggedCount && (
        <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          {unitCount - flaggedCount} unit kerja lainnya berstatus Normal.
        </p>
      )}
    </div>
  );
}

function AreaAlertRow({ area, isCurrent, onSelect }) {
  const status = getStatus(area.status);
  const content = (
    <>
      <span className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${status.badge}`}>{status.label}</span>
        <span className="text-sm font-semibold text-slate-800">{area.name}</span>
        <span className="text-xs text-slate-500">{area.unitStatus.total} unit</span>
        {isCurrent && <span className="text-xs font-medium text-bri-nusantara">· sedang dibuka</span>}
      </span>
      <span className={`mt-1 block text-sm ${status.text}`}>{unitStatusText(area.unitStatus)}</span>
    </>
  );
  if (isCurrent) {
    return (
      <div aria-current="page" className="bg-blue-50 px-4 py-3">
        {content}
      </div>
    );
  }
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
