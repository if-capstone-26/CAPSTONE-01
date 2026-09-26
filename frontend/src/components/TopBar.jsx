import { Bell, ChevronDown, CircleUserRound } from "lucide-react";
import logoBri from "../assets/logo-bri.png";

export default function TopBar({ user, hasNotification }) {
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
            className="relative rounded p-1 hover:bg-white/10"
            aria-label="Notifikasi"
          >
            <Bell size={20} />
            {hasNotification && (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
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