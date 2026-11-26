import { ErrorRetry } from "../../components/common/AsyncState";
import useAsync from "../../hooks/useAsync";
import { getLatestSelection } from "../../services/selectionService";
import { getConditionSummary, getUkoDashboard } from "../../services/ukoService";
import UnitCluster from "../anomaly/UnitCluster";
import UkoDashboard from "../uko/UkoDashboard";
import DetailNav from "./DetailNav";
import SelectedActions from "./SelectedActions";
import StatusReasons from "./StatusReasons";
import UnitUnavailable from "./UnitUnavailable";
import { unavailableReason } from "./unitAccess";

export default function UnitDetail({ unitCode, areaName, fallbackName, onBack, parents }) {
  const dashboard = useAsync(() => getUkoDashboard(unitCode), `detail:${unitCode}`);
  const summary = useAsync(() => getConditionSummary(unitCode), `summary:${unitCode}`);
  const selection = useAsync(() => getLatestSelection(unitCode), `selection:${unitCode}`);
  const data = dashboard.data;
  const reason = dashboard.state === "error" ? unavailableReason(dashboard.error) : null;

  if (data) {
    return (
      <UkoDashboard
        data={data}
        showBanners={false}
        summaryState={summary.state}
        summary={summary.data}
        onRetrySummary={summary.reload}
        top={<DetailNav areaName={areaName} unitName={data.unit.name} onBack={onBack} parents={parents} />}
        beforePeriod={
          <>
            <StatusReasons status={data.status} alerts={data.alerts} />
            <UnitCluster unitCode={unitCode} />
          </>
        }
        actions={<SelectedActions state={selection.state} selection={selection.data} onRetry={selection.reload} />}
      />
    );
  }

  return (
    <main className="mx-auto max-w-[1440px] space-y-4 px-6 py-6">
      <DetailNav areaName={areaName} unitName={fallbackName ?? "Unit kerja"} onBack={onBack} parents={parents} />
      {dashboard.state === "loading" && <p className="text-sm text-slate-600">Memuat dashboard unit kerja…</p>}
      {reason && <UnitUnavailable reason={reason} areaName={areaName} onBack={onBack} />}
      {dashboard.state === "error" && !reason && (
        <ErrorRetry message="Dashboard unit kerja belum bisa dimuat." onRetry={dashboard.reload} />
      )}
    </main>
  );
}
