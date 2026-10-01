import { useEffect, useState } from "react";
import { getUkoDetail, saveRecommendations } from "./services/ukoService";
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
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState(null);
  const [selectedKpi, setSelectedKpi] = useState(null);

  useEffect(() => {
    getUkoDetail().then((result) => {
      setData(result);
      setPeriod(result.period.active);
      setSelectedKpi(result.defaultTrend);
    });
  }, []);

  if (!data) return <p className="p-6">Memuat...</p>;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar user={data.user} hasNotification />
      <main className="mx-auto max-w-[1440px] space-y-4 p-6">
        <UkoHeader uko={data.uko} status={data.status} />
        <PeriodSelector
          period={data.period}
          activeId={period}
          onChange={setPeriod}
        />
        <AlertBanner alerts={data.alerts} />
        <KpiCards
          kpis={data.kpis}
          selectedId={selectedKpi}
          onSelect={setSelectedKpi}
        />
        <TrendChart
          trend={data.trends[selectedKpi]}
          rangeLabel={data.period.rangeLabel}
        />
        <ProductTable groups={data.productGroups} />
        <AnalysisPanel analysis={data.analysis} />
        <RecommendationPanel
          recommendations={data.recommendations}
          onSave={(ids) => saveRecommendations(data.uko.code, ids)}
        />
      </main>
    </div>
  );
}