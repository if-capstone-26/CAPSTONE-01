import { useEffect, useRef, useState } from "react";
import { ErrorRetry } from "../../components/common/AsyncState";
import EmptyState from "../../components/common/EmptyState";
import TopBar from "../../components/layout/TopBar";
import useAsync from "../../hooks/useAsync";
import usePath from "../../hooks/usePath";
import { hasUnseenAlerts, markAlertsSeen } from "../../services/alertSeenService";
import { getRegionalDashboard } from "../../services/regionalService";
import { isActionable } from "../../utils/status";
import AreaDashboard from "../area/AreaDashboard";
import DetailNav from "../drilldown/DetailNav";
import { HOME_PATH } from "../drilldown/drilldownRoutes";
import UnitDetail from "../drilldown/UnitDetail";
import RegionalAlertPanel from "./RegionalAlertPanel";
import RegionalDashboard from "./RegionalDashboard";
import { areaPath, areaUnitPath, parseRegionalPath } from "./regionalRoutes";

const PAGE = "mx-auto max-w-[1440px] px-6 py-6";

export default function RegionalPage({ user }) {
  const dashboard = useAsync(() => getRegionalDashboard(user), `regional:${user.id}`);
  const [path, navigate] = usePath();
  const [, setSeenVersion] = useState(0);
  const savedScroll = useRef({ home: 0, area: 0 });

  const data = dashboard.data;
  const { areaCode, unitCode } = parseRegionalPath(path);
  const level = unitCode ? "unit" : areaCode ? "area" : "home";
  const regionName = data?.region.name ?? user.region?.name ?? "Regional";
  const regionCode = data?.region.code ?? user.region?.code ?? "regional";
  const area = data?.areas.find((entry) => entry.code === areaCode);
  const unitAlerts = (data?.areas ?? []).flatMap((entry) => entry.units).map((unit) => ({ id: unit.code, level: unit.status }));
  const flaggedCount = unitAlerts.filter((alert) => isActionable(alert.level)).length;

  useEffect(() => {
    window.scrollTo(0, level === "unit" ? 0 : savedScroll.current[level]);
  }, [level, areaCode]);

  function openArea(entry) {
    if (level === "home") savedScroll.current.home = window.scrollY;
    savedScroll.current.area = 0;
    navigate(areaPath(entry.code));
  }

  function openUnit(unit) {
    savedScroll.current.area = window.scrollY;
    navigate(areaUnitPath(areaCode, unit.code));
  }

  function goHome() {
    navigate(HOME_PATH);
  }

  function goArea() {
    navigate(areaPath(areaCode));
  }

  function markSeen() {
    markAlertsSeen(user.id, regionCode, unitAlerts);
    setSeenVersion((version) => version + 1);
  }

  const homeCrumb = { label: regionName, onClick: goHome };
  const profileRows = [
    { label: "Wilayah", value: regionName },
    {
      label: "Akses",
      value: data ? `Hanya baca, ${data.areas.length} area dan ${data.totals.unitCount} unit kerja` : "Hanya baca",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar
        user={user}
        profileRows={profileRows}
        bell={
          data && {
            count: flaggedCount,
            showBadge: hasUnseenAlerts(user.id, regionCode, unitAlerts),
            onClick: markSeen,
            renderPanel: (close) => (
              <RegionalAlertPanel
                areas={data.areas}
                dataDate={data.dataDate}
                currentCode={areaCode}
                onClose={close}
                onSelectArea={openArea}
              />
            ),
          }
        }
      />

      {dashboard.state === "loading" && <p className={`${PAGE} text-sm text-slate-600`}>Memuat dashboard Regional…</p>}
      {dashboard.state === "error" && (
        <div className={PAGE}>
          <ErrorRetry message="Dashboard Regional belum bisa dimuat." onRetry={dashboard.reload} />
        </div>
      )}

      {data && areaCode && !area && (
        <main className={PAGE}>
          <EmptyState
            message="Area ini tidak ditemukan di wilayah Anda."
            actionLabel={`Kembali ke ${regionName}`}
            onAction={goHome}
          />
        </main>
      )}

      {area && level === "unit" && (
        <UnitDetail
          key={unitCode}
          unitCode={unitCode}
          areaName={area.name}
          fallbackName={area.units.find((unit) => unit.code === unitCode)?.name}
          onBack={goArea}
          parents={[homeCrumb, { label: area.name, onClick: goArea }]}
        />
      )}

      {area && (
        <div hidden={level === "unit"}>
          <AreaDashboard
            key={area.code}
            data={area}
            onSelectUnit={openUnit}
            top={<DetailNav unitName={area.name} parents={[homeCrumb]} />}
          />
        </div>
      )}

      {data && (
        <div hidden={level !== "home"}>
          <RegionalDashboard data={data} onSelectArea={openArea} />
        </div>
      )}
    </div>
  );
}
