import { useState } from "react";
import { ErrorRetry } from "../../components/common/AsyncState";
import TopBar from "../../components/layout/TopBar";
import useAsync from "../../hooks/useAsync";
import { hasUnseenAlerts, markAlertsSeen } from "../../services/alertSeenService";
import { getAreaDashboard } from "../../services/areaService";
import { isActionable } from "../../utils/status";
import AreaAlertPanel from "./AreaAlertPanel";
import AreaDashboard from "./AreaDashboard";

export default function AreaPage({ user, onSelectUnit }) {
  const dashboard = useAsync(() => getAreaDashboard(user), `area:${user.id}`);
  const [, setSeenVersion] = useState(0);

  const data = dashboard.data;
  const areaCode = data?.area.code ?? user.area?.code ?? "area";
  const unitAlerts = (data?.units ?? []).map((unit) => ({ id: unit.code, level: unit.status }));
  const flaggedCount = unitAlerts.filter((alert) => isActionable(alert.level)).length;

  function markSeen() {
    markAlertsSeen(user.id, areaCode, unitAlerts);
    setSeenVersion((version) => version + 1);
  }

  const profileRows = [
    { label: "Wilayah", value: `${data?.area.name ?? user.area?.name ?? "-"} · ${data?.area.region ?? user.region?.name ?? "-"}` },
    { label: "Akses", value: data ? `Hanya baca, ${data.totals.unitCount} unit kerja` : "Hanya baca" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar
        user={user}
        profileRows={profileRows}
        bell={
          data && {
            count: flaggedCount,
            showBadge: hasUnseenAlerts(user.id, areaCode, unitAlerts),
            onClick: markSeen,
            renderPanel: (close) => (
              <AreaAlertPanel units={data.units} dataDate={data.area.dataDate} onClose={close} onSelectUnit={onSelectUnit} />
            ),
          }
        }
      />

      {dashboard.state === "loading" && (
        <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">Memuat dashboard Area…</p>
      )}
      {dashboard.state === "error" && (
        <div className="mx-auto max-w-[1440px] px-6 py-6">
          <ErrorRetry message="Dashboard Area belum bisa dimuat." onRetry={dashboard.reload} />
        </div>
      )}
      {data && <AreaDashboard data={data} onSelectUnit={onSelectUnit} />}
    </div>
  );
}
