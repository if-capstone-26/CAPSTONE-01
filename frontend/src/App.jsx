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

export default function App() {
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [period, setPeriod] = useState(null);
  const [selectedKpi, setSelectedKpi] = useState(null);
  const [error, setError] = useState(null);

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

  if (error) return <p className="p-6 text-red-600">Gagal memuat data.</p>;
  if (!user) return <p className="p-6">Memuat...</p>;

  const topBarUser = { name: user.name, role: user.roleLabel };

  if (!user.uko) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar user={topBarUser} hasNotification />
        <p className="p-6 text-sm text-slate-600">
          Dashboard UKO hanya tersedia untuk Pimpinan UKO.
        </p>
      </div>
    );
  }

  if (!data) return <p className="p-6">Memuat...</p>;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar user={topBarUser} hasNotification />
      <main className="mx-auto max-w-[1440px] space-y-4 p-6">
        <UkoHeader uko={data.uko} status={data.status} />
        <PeriodSelector
          period={data.period}
          activeId={period}
          onChange={changePeriod}
        />
        <AlertBanner alerts={data.alerts} />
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
    </div>
  );
}
