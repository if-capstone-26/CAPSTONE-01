import { useRef, useState } from "react";
import TopBar from "../../components/layout/TopBar";
import useAsync from "../../hooks/useAsync";
import { hasUnseenAlerts, markAlertsSeen } from "../../services/alertSeenService";
import {
  getConditionSummary,
  getRecommendations,
  getUkoDashboard,
  saveRecommendations,
} from "../../services/ukoService";
import { isActionable } from "../../utils/status";
import EwsAlertModal from "./EwsAlertModal";
import RecommendationPanel from "./RecommendationPanel";
import UkoDashboard from "./UkoDashboard";

const HIGHLIGHT_MS = 2500;

export default function UkoPage({ user }) {
  const unitCode = user.uko.code;
  const dashboard = useAsync(() => getUkoDashboard(unitCode), unitCode);
  const summary = useAsync(() => getConditionSummary(unitCode), unitCode);
  const recommendations = useAsync(user.canSelectRecommendations ? getRecommendations : null, "recommendations");

  const [popupChoice, setPopupChoice] = useState(null);
  const [, setSeenVersion] = useState(0);
  const [highlight, setHighlight] = useState(false);
  const bannerRef = useRef(null);

  const data = dashboard.data;
  const alerts = data?.alerts ?? [];

  const hasNewAlerts = data ? hasUnseenAlerts(user.id, unitCode, data.alerts) : false;
  const isPopupOpen = popupChoice ?? hasNewAlerts;

  function markSeen() {
    markAlertsSeen(user.id, unitCode, alerts);
    setSeenVersion((version) => version + 1);
  }

  function openPopup() {
    markSeen();
    setPopupChoice(true);
  }

  function closePopup() {
    markSeen();
    setPopupChoice(false);
  }

  function viewInDashboard() {
    closePopup();
    const banner = bannerRef.current;
    if (!banner) return;
    banner.scrollIntoView({ behavior: "smooth", block: "center" });
    banner.focus({ preventScroll: true });
    setHighlight(true);
    setTimeout(() => setHighlight(false), HIGHLIGHT_MS);
  }

  const profileRows = [
    { label: "Unit kerja", value: `${user.uko.name} · ${user.uko.code}` },
    { label: "Wilayah", value: `${user.area?.name ?? data?.unit.area ?? "-"} · ${user.region?.name ?? data?.unit.region ?? "-"}` },
    { label: "Akses", value: "Data unit kerja sendiri" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar
        user={user}
        profileRows={profileRows}
        bell={{
          count: alerts.filter((alert) => isActionable(alert.level)).length,
          showBadge: hasNewAlerts,
          onClick: data ? openPopup : undefined,
        }}
      />

      {dashboard.state === "loading" && <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">Memuat dashboard…</p>}
      {dashboard.state === "error" && (
        <p className="mx-auto max-w-[1440px] px-6 py-6 text-sm text-slate-600">
          {dashboard.error?.status === 404 ? "Data dashboard unit ini belum tersedia." : "Dashboard belum bisa dimuat. Coba muat ulang halaman."}
        </p>
      )}

      {data && (
        <>
          <UkoDashboard
            ref={bannerRef}
            data={data}
            highlightAlerts={highlight}
            summaryState={summary.state}
            summary={summary.data}
            onRetrySummary={summary.reload}
            actions={
              user.canSelectRecommendations && (
                <RecommendationPanel
                  state={recommendations.state}
                  recommendations={recommendations.data}
                  onRetry={recommendations.reload}
                  onSave={(ids) => saveRecommendations(recommendations.data.runId, ids)}
                />
              )
            }
          />
          <EwsAlertModal
            open={isPopupOpen}
            alerts={data.alerts}
            unitName={data.unit.name}
            onClose={closePopup}
            onViewDetail={viewInDashboard}
          />
        </>
      )}
    </div>
  );
}
