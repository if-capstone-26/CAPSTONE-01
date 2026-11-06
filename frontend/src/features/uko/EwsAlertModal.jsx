import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { getStatus, isActionable, sortByStatus } from "../../utils/status";
import AlertItem from "./AlertItem";

export default function EwsAlertModal({ open, alerts, unitName, onClose, onViewDetail }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const active = sortByStatus(alerts.filter((alert) => isActionable(alert.level)));
  const worst = active[0]?.level ?? "normal";
  const headerStatus = getStatus(worst);
  const HeaderIcon = headerStatus.icon;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="ews-modal-title"
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-left shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
        <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${headerStatus.iconWrap}`}>
          <HeaderIcon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="ews-modal-title" className="text-base font-semibold text-bri-navy">
            {active.length ? "Peringatan dini terdeteksi" : "Tidak ada peringatan aktif"}
          </h2>
          <p className="text-sm text-slate-600">
            {active.length
              ? `${active.length} peringatan perlu perhatian di ${unitName}`
              : `Kinerja ${unitName} dalam batas normal`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-bri-nusantara"
          aria-label="Tutup pop-up peringatan"
        >
          <X size={18} />
        </button>
      </div>

      {active.length > 0 && (
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto px-5 py-4">
          {active.map((alert) => (
            <AlertItem key={alert.id} alert={alert} variant="compact" as="li" />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-bri-nusantara"
        >
          Tutup
        </button>
        {active.length > 0 && (
          <button
            type="button"
            onClick={onViewDetail}
            className="rounded-lg bg-bri-nusantara px-4 py-2 text-sm font-medium text-white hover:bg-bri-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
          >
            Lihat di dashboard
          </button>
        )}
      </div>
    </dialog>
  );
}
