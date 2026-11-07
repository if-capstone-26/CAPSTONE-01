import TopBar from "./components/layout/TopBar";
import AreaPage from "./features/area/AreaPage";
import UkoPage from "./features/uko/UkoPage";
import useAsync from "./hooks/useAsync";
import { getCurrentUser } from "./services/ukoService";

export default function App() {
  const me = useAsync(getCurrentUser, "me");

  if (me.state === "error") return <p className="p-6 text-red-700">Gagal memuat data pengguna.</p>;
  if (me.state !== "ready") return <p className="p-6 text-slate-600">Memuat…</p>;

  const user = me.data;
  if (user.uko) return <UkoPage user={user} />;
  if (user.role === "area") return <AreaPage user={user} />;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar user={user} />
      <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">
        Dashboard untuk {user.roleLabel} belum tersedia.
      </p>
    </div>
  );
}
