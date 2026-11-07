import { useEffect, useRef, useState } from "react";
import { ErrorRetry } from "../../components/common/AsyncState";
import TopBar from "../../components/layout/TopBar";
import useAsync from "../../hooks/useAsync";
import usePath from "../../hooks/usePath";
import { hasUnseenAlerts, markAlertsSeen } from "../../services/alertSeenService";
import { getAreaDashboard } from "../../services/areaService";
import { isActionable } from "../../utils/status";
import { HOME_PATH, parseUnitCode, unitPath } from "../drilldown/drilldownRoutes";
import UnitDetail from "../drilldown/UnitDetail";
import AreaAlertPanel from "./AreaAlertPanel";
import AreaDashboard from "./AreaDashboard";

export default function AreaPage({ user }) {
  const dashboard = useAsync(() => getAreaDashboard(user), `area:${user.id}`);
  const [path, navigate] = usePath();
  const [, setSeenVersion] = useState(0);
  const savedScroll = useRef(0);

  const data = dashboard.data;
  const unitCode = parseUnitCode(path);
  const areaName = data?.area.name ?? user.area?.name ?? "Area";
  const areaCode = data?.area.code ?? user.area?.code ?? "area";
  const unitAlerts = (data?.units ?? []).map((unit) => ({ id: unit.code, level: unit.status }));
  const flaggedCount = unitAlerts.filter((alert) => isActionable(alert.level)).length;
  const selectedUnit = data?.units.find((unit) => unit.code === unitCode);

  useEffect(() => {
    window.scrollTo(0, unitCode ? 0 : savedScroll.current);
  }, [unitCode]);

  function openUnit(unit) {
    if (!unitCode) savedScroll.current = window.scrollY;
    navigate(unitPath(unit.code));
  }

  function backToArea() {
    navigate(HOME_PATH);
  }

  function markSeen() {
    markAlertsSeen(user.id, areaCode, unitAlerts);
    setSeenVersion((version) => version + 1);
  }

  const profileRows = [
    { label: "Wilayah", value: `${areaName} · ${data?.area.region ?? user.region?.name ?? "-"}` },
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
              <AreaAlertPanel
                units={data.units}
                dataDate={data.area.dataDate}
                currentCode={unitCode}
                onClose={close}
                onSelectUnit={openUnit}
              />
            ),
          }
        }
      />

      {unitCode && (
        <UnitDetail
          key={unitCode}
          unitCode={unitCode}
          areaName={areaName}
          fallbackName={selectedUnit?.name}
          onBack={backToArea}
        />
      )}

      <div hidden={Boolean(unitCode)}>
        {dashboard.state === "loading" && (
          <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">Memuat dashboard Area…</p>
        )}
        {dashboard.state === "error" && (
          <div className="mx-auto max-w-[1440px] px-6 py-6">
            <ErrorRetry message="Dashboard Area belum bisa dimuat." onRetry={dashboard.reload} />
          </div>
        )}
        {data && <AreaDashboard data={data} onSelectUnit={openUnit} />}
      </div>
    </div>
  );
}
