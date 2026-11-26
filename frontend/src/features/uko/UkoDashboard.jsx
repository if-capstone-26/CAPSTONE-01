import { forwardRef, useState } from "react";
import EmptyState from "../../components/common/EmptyState";
import { FALLBACK_PERIOD_ID } from "../../services/ukoDashboardMapper";
import ConditionSummary from "./ConditionSummary";
import EwsBanners from "./EwsBanners";
import KpiCards from "./KpiCards";
import PeriodSelector from "./PeriodSelector";
import RatioTable from "./RatioTable";
import TrendPanel from "./TrendPanel";
import UkoHeader from "./UkoHeader";

const DEFAULT_SELECTION = { metric: "dpk", jenis: "IWS", product: "Total", loanSub: "Total" };

const UkoDashboard = forwardRef(function UkoDashboard(
  { data, summaryState, summary, onRetrySummary, highlightAlerts = false, showBanners = true, top, beforePeriod, actions },
  bannerRef
) {
  const availablePeriods = data.periods.filter((item) => item.available);
  const firstPeriod = availablePeriods[0] ?? data.periods[0];
  const fallbackPeriod = availablePeriods.find((item) => item.id === FALLBACK_PERIOD_ID) ?? firstPeriod;
  const [periodId, setPeriodId] = useState(firstPeriod.id);
  const [selection, setSelection] = useState(DEFAULT_SELECTION);
  const period = data.periods.find((item) => item.id === periodId);
  const hasLoans = data.unit.hasLoans !== false;

  function selectMetric(metric, loanSub) {
    setSelection((current) => ({ ...current, metric, ...(loanSub ? { loanSub } : {}) }));
  }

  return (
    <main className="mx-auto max-w-[1440px] space-y-4 px-6 py-6">
      {top}
      <UkoHeader unit={data.unit} status={data.status} />
      {beforePeriod}
      <PeriodSelector periods={data.periods} activeId={periodId} onChange={setPeriodId} />
      {showBanners && <EwsBanners ref={bannerRef} alerts={data.alerts} highlighted={highlightAlerts} />}
      {period.available ? (
        <>
          <KpiCards
            kpis={data.kpis}
            period={period}
            hasLoans={hasLoans}
            selectedMetric={selection.metric}
            onSelect={selectMetric}
          />
          <TrendPanel
            charts={data.charts}
            period={period}
            selection={selection}
            onChange={(patch) => setSelection((current) => ({ ...current, ...patch }))}
            hasCorporateFunds={data.unit.hasCorporateFunds !== false}
          />
        </>
      ) : (
        <EmptyState
          message={`Data ${period.label} belum tersedia.`}
          actionLabel={`Tampilkan ${fallbackPeriod.label}`}
          onAction={() => setPeriodId(fallbackPeriod.id)}
        />
      )}
      <RatioTable ratios={data.ratios} asOf={data.ratiosAsOf} period={period} />
      <ConditionSummary state={summaryState} summary={summary} onRetry={onRetrySummary} />
      {actions}
    </main>
  );
});

export default UkoDashboard;
