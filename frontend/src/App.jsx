import { useCallback, useEffect, useMemo, useState } from "react";
import TopBar from "./components/layout/TopBar";
import AreaPage from "./features/area/AreaPage";
import LoginPage from "./features/auth/LoginPage";
import RegionalPage from "./features/regional/RegionalPage";
import { SessionContext } from "./features/auth/SessionContext";
import UkoPage from "./features/uko/UkoPage";
import useAsync from "./hooks/useAsync";
import usePath from "./hooks/usePath";
import { logout } from "./services/authService";
import { DEV_USER_ID, hasToken, onSessionExpired } from "./services/session";
import { getCurrentUser } from "./services/ukoService";

const LOGIN_PATH = "/login";
const HOME_PATH = "/";

export default function App() {
  const [path, navigate] = usePath();
  const [sessionVersion, setSessionVersion] = useState(0);
  const [notice, setNotice] = useState(null);

  const signedIn = hasToken();
  const showLogin = !signedIn && (path === LOGIN_PATH || !DEV_USER_ID);
  const me = useAsync(showLogin ? null : getCurrentUser, `me:${sessionVersion}`);

  useEffect(
    () =>
      onSessionExpired(() => {
        setNotice("expired");
        setSessionVersion((version) => version + 1);
        navigate(LOGIN_PATH);
      }),
    [navigate]
  );

  useEffect(() => {
    if (signedIn && path === LOGIN_PATH) navigate(HOME_PATH);
  }, [signedIn, path, navigate]);

  const handleLoggedIn = useCallback(() => {
    setNotice(null);
    setSessionVersion((version) => version + 1);
    navigate(HOME_PATH);
  }, [navigate]);

  const handleLogout = useCallback(async () => {
    await logout();
    setNotice("loggedOut");
    setSessionVersion((version) => version + 1);
    navigate(LOGIN_PATH);
  }, [navigate]);

  const session = useMemo(() => ({ onLogout: signedIn ? handleLogout : null }), [signedIn, handleLogout]);

  if (showLogin) return <LoginPage notice={notice} onLoggedIn={handleLoggedIn} />;
  if (me.state === "error") return <p className="p-6 text-red-700">Gagal memuat data pengguna.</p>;
  if (me.state !== "ready") return <p className="p-6 text-slate-600">Memuat…</p>;

  return (
    <SessionContext.Provider value={session}>
      <Dashboard user={me.data} />
    </SessionContext.Provider>
  );
}

function Dashboard({ user }) {
  if (user.uko) return <UkoPage user={user} />;
  if (user.role === "area") return <AreaPage user={user} />;
  if (user.role === "regional") return <RegionalPage user={user} />;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar user={user} />
      <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">
        Dashboard untuk {user.roleLabel} belum tersedia.
      </p>
    </div>
  );
}
