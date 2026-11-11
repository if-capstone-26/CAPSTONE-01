import { useRef, useState } from "react";
import { Bell, ChevronDown, CircleUserRound, LogOut } from "lucide-react";
import { useSession } from "../../features/auth/SessionContext";
import useDismiss from "../../hooks/useDismiss";
import Brand from "./Brand";

export default function TopBar({ user, bell, profileRows = [] }) {
  const [openMenu, setOpenMenu] = useState(null);
  const bellRef = useRef(null);
  const profileRef = useRef(null);
  useDismiss(bellRef, openMenu === "bell", () => setOpenMenu(null));
  useDismiss(profileRef, openMenu === "profile", () => setOpenMenu(null));

  const badgeCount = bell?.showBadge ? bell.count : 0;
  const bellLabel = badgeCount ? `Notifikasi, ${badgeCount} peringatan baru` : "Notifikasi";

  function handleBellClick() {
    bell?.onClick?.();
    if (bell?.renderPanel) setOpenMenu((current) => (current === "bell" ? null : "bell"));
  }

  return (
    <header className="border-b-4 border-bri-oranye bg-bri-nusantara text-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-4">
        <Brand />

        <div className="flex items-center gap-5">
          {bell && (
            <div ref={bellRef} className="relative">
              <button
                type="button"
                onClick={handleBellClick}
                className="relative rounded p-1 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
                aria-label={bellLabel}
                aria-haspopup={bell.renderPanel ? "true" : "dialog"}
                aria-expanded={bell.renderPanel ? openMenu === "bell" : undefined}
              >
                <Bell size={20} />
                {badgeCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-bri-nusantara"
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
              {openMenu === "bell" && bell.renderPanel?.(() => setOpenMenu(null))}
            </div>
          )}

          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((current) => (current === "profile" ? null : "profile"))}
              aria-haspopup="true"
              aria-expanded={openMenu === "profile"}
              className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
            >
              <CircleUserRound size={22} aria-hidden="true" />
              <span>
                {user.name} · {user.roleLabel}
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {openMenu === "profile" && <ProfileMenu user={user} rows={profileRows} />}
          </div>
        </div>
      </div>
    </header>
  );
}

function ProfileMenu({ user, rows }) {
  const { onLogout } = useSession();
  return (
    <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-lg border border-slate-200 bg-white p-4 text-slate-800 shadow-lg">
      <p className="text-sm font-semibold text-bri-navy">{user.name}</p>
      <p className="text-xs text-slate-500">{user.roleLabel}</p>
      <dl className="mt-3 space-y-2 border-t border-slate-200 pt-3">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs text-slate-500">{row.label}</dt>
            <dd className="text-sm text-slate-800">{row.value}</dd>
          </div>
        ))}
      </dl>
      {onLogout && (
        <button
          type="button"
          onClick={onLogout}
          className="mt-3 flex w-full items-center gap-2 rounded-md border-t border-slate-200 px-2 pt-3 text-sm font-medium text-slate-700 hover:text-bri-navy focus-visible:outline-2 focus-visible:outline-bri-nusantara"
        >
          <LogOut size={16} aria-hidden="true" />
          Keluar
        </button>
      )}
    </div>
  );
}
