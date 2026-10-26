import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { getSeverity, getWorstSeverity, isActionable, sortAlerts } from "../utils/severity";

export default function EwsAlertModal({ open, alerts, ukoName, onClose, onViewDetail }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const sorted = sortAlerts(alerts);
  const actionableCount = alerts.filter(isActionable).length;
  const worst = getWorstSeverity(alerts);
  const headerTone = getSeverity(worst ?? "info");
  const HeaderIcon = headerTone.icon;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="ews-modal-title"
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-left shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
        <span
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${headerTone.iconWrap}`}
        >
          <HeaderIcon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="ews-modal-title" className="text-base font-semibold text-blue-900">
            {actionableCount
              ? "Peringatan dini terdeteksi"
              : "Tidak ada peringatan aktif"}
          </h2>
          <p className="text-sm text-slate-600">
            {actionableCount
              ? `${actionableCount} peringatan perlu perhatian di ${ukoName}`
              : `Kinerja ${ukoName} dalam batas normal`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700"
          aria-label="Tutup pop-up peringatan"
        >
          <X size={18} />
        </button>
      </div>

      {sorted.length > 0 && (
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto px-5 py-4">
          {sorted.map((alert) => {
            const tone = getSeverity(alert.severity);
            const Icon = tone.icon;
            return (
              <li
                key={alert.id}
                className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${tone.box}`}
              >
                <Icon size={18} className={`mt-0.5 shrink-0 ${tone.title}`} aria-hidden="true" />
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${tone.title}`}>
                    <span className="sr-only">{tone.label}: </span>
                    {alert.title}
                  </p>
                  <p className={`text-sm ${tone.text}`}>{alert.description}</p>
                </div>
                <span
                  className={`ml-auto shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${tone.badge}`}
                  aria-hidden="true"
                >
                  {tone.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          Tutup
        </button>
        {sorted.length > 0 && (
          <button
            type="button"
            onClick={() => {
              dialogRef.current?.close();
              onViewDetail();
            }}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Lihat di dashboard
          </button>
        )}
      </div>
    </dialog>
  );
}
