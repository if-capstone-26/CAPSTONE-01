import PageHeader from "../../components/layout/PageHeader";
import RegionClusters from "../anomaly/RegionClusters";
import AreaSummary from "../area/AreaSummary";
import ComparisonPanel from "../comparison/ComparisonPanel";
import AreaList from "./AreaList";

export default function RegionalDashboard({ data, onSelectArea }) {
  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
      <PageHeader
        title={data.region.name}
        subtitle={`${data.areas.length} area · ${data.totals.unitCount} unit kerja`}
        dataDate={data.dataDate}
        updatedAt={data.updatedAt}
      />
      <AreaSummary totals={data.totals} dataDate={data.dataDate} />
      <RegionClusters areas={data.areas} onSelectArea={onSelectArea} />
      <AreaList areas={data.areas} onSelectArea={onSelectArea} />
      <ComparisonPanel entries={data.areas} entityLabel="area" dataDate={data.dataDate} onSelect={onSelectArea} />
    </main>
  );
}
