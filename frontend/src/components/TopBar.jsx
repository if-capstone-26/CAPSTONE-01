import { Bell, ChevronDown, CircleUserRound } from "lucide-react";
import logoBri from "../assets/logo-bri.png";
import { getSeverity } from "../utils/severity";

// alertCount: jumlah peringatan (warning + critical); alertLevel: tingkat tertinggi
export default function TopBar({ user, alertCount = 0, alertLevel = null, onBellClick }) {
  const badgeTone = alertLevel ? getSeverity(alertLevel) : null;
  const bellLabel = alertCount
    ? `Notifikasi, ${alertCount} peringatan aktif`
    : "Notifikasi, tidak ada peringatan aktif";

  return (
    <header className="bg-blue-800 text-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-3">
        <div className="flex items-center gap-4">
          <img src={logoBri} alt="BRI" className="h-7 w-auto brightness-0 invert" />
          <span className="h-5 w-px bg-white/40" aria-hidden="true" />
          <span className="text-sm font-medium">Monitoring Kinerja UKO</span>
        </div>

        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={onBellClick}
            disabled={!onBellClick}
            className="relative rounded p-1 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:cursor-default disabled:hover:bg-transparent"
            aria-label={bellLabel}
            aria-haspopup="dialog"
          >
            <Bell size={20} />
            {alertCount > 0 && badgeTone && (
              <span
                aria-hidden="true"
                className={`absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none text-white ring-2 ring-blue-800 ${badgeTone.dot}`}
              >
                {alertCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-white/10"
          >
            <CircleUserRound size={22} />
            <span>
              {user.name} · {user.role}
            </span>
            <ChevronDown size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}
