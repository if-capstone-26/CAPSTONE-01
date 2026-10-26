import { useEffect, useState } from "react";
import {
  getCurrentUser,
  getRecommendations,
  getUkoDetail,
  saveRecommendations,
} from "./services/ukoService";
import TopBar from "./components/TopBar";
import UkoHeader from "./components/UkoHeader";
import PeriodSelector from "./components/PeriodSelector";
import AlertBanner from "./components/AlertBanner";
import KpiCards from "./components/KpiCards";
import TrendChart from "./components/TrendChart";
import ProductTable from "./components/ProductTable";
import AnalysisPanel from "./components/AnalysisPanel";
import RecommendationPanel from "./components/RecommendationPanel";
import EwsAlertModal from "./components/EwsAlertModal";
import { markEwsSeen, shouldShowEws } from "./utils/ewsSession";
import { getWorstSeverity, isActionable } from "./utils/severity";

export default function App() {
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [period, setPeriod] = useState(null);
  const [selectedKpi, setSelectedKpi] = useState(null);
  const [error, setError] = useState(null);
  const [isEwsOpen, setIsEwsOpen] = useState(false);
  const [isAlertHighlighted, setIsAlertHighlighted] = useState(false);

  useEffect(() => {
    async function load() {
      const me = await getCurrentUser();
      setUser(me);
      if (!me.uko) return;
      const [detail, recs] = await Promise.all([
        getUkoDetail(me.uko.code),
        me.canSelectRecommendations ? getRecommendations() : null,
      ]);
      setData(detail);
      setPeriod(detail.period.active);
      setSelectedKpi(detail.defaultTrend);
      setRecommendations(recs);
      setIsEwsOpen(shouldShowEws(me.uko.code, detail.alerts));
    }
    load().catch(setError);
  }, []);

  function changePeriod(periodId) {
    setPeriod(periodId);
    getUkoDetail(user.uko.code, periodId)
      .then((detail) => {
        setData(detail);
        if (!detail.trends[selectedKpi]) setSelectedKpi(detail.defaultTrend);
      })
      .catch(setError);
  }

  function closeEws() {
    setIsEwsOpen(false);
    if (data) markEwsSeen(data.uko.code, data.alerts);
  }

  function viewEwsDetail() {
    closeEws();
    const banner = document.getElementById("ews-alerts");
    if (!banner) return;
    banner.scrollIntoView({ behavior: "smooth", block: "center" });
    banner.focus({ preventScroll: true });
    setIsAlertHighlighted(true);
    setTimeout(() => setIsAlertHighlighted(false), 2500);
  }

  if (error) return <p className="p-6 text-red-600">Gagal memuat data.</p>;
  if (!user) return <p className="p-6">Memuat...</p>;

  const topBarUser = { name: user.name, role: user.roleLabel };

  if (!user.uko) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar user={topBarUser} />
        <p className="p-6 text-sm text-slate-600">
          Dashboard UKO hanya tersedia untuk Pimpinan UKO.
        </p>
      </div>
    );
  }

  if (!data) return <p className="p-6">Memuat...</p>;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar
        user={topBarUser}
        alertCount={data.alerts.filter(isActionable).length}
        alertLevel={getWorstSeverity(data.alerts)}
        onBellClick={() => setIsEwsOpen(true)}
      />
      <main className="mx-auto max-w-[1440px] space-y-4 p-6">
        <UkoHeader
          uko={data.uko}
          status={data.status}
          alerts={data.alerts}
          onStatusClick={() => setIsEwsOpen(true)}
        />
        <PeriodSelector
          period={data.period}
          activeId={period}
          onChange={changePeriod}
        />
        <AlertBanner alerts={data.alerts} highlighted={isAlertHighlighted} />
        <KpiCards
          kpis={data.kpis}
          selectedId={selectedKpi}
          onSelect={setSelectedKpi}
        />
        <TrendChart
          key={selectedKpi}
          trend={data.trends[selectedKpi]}
          breakdown={selectedKpi === "dpk" ? data.dpkBreakdown : null}
          rangeLabel={data.period.rangeLabel}
        />
        <ProductTable groups={data.productGroups} />
        <AnalysisPanel analysis={data.analysis} />
        {recommendations && (
          <RecommendationPanel
            key={recommendations.runId}
            recommendations={recommendations}
            onSave={(ids) => saveRecommendations(recommendations.runId, ids)}
          />
        )}
      </main>
      <EwsAlertModal
        open={isEwsOpen}
        alerts={data.alerts}
        ukoName={data.uko.name}
        onClose={closeEws}
        onViewDetail={viewEwsDetail}
      />
    </div>
  );
}
