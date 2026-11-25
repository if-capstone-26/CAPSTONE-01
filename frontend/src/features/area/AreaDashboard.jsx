import ComparisonPanel from "../comparison/ComparisonPanel";
import AreaHeader from "./AreaHeader";
import AreaSummary from "./AreaSummary";
import UnitList from "./UnitList";
import { describeExcludedUnits, toComparisonEntries } from "./unitComparison";

export default function AreaDashboard({ data, onSelectUnit, top }) {
  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
      {top}
      <AreaHeader area={data.area} unitCount={data.totals.unitCount} />
      <AreaSummary totals={data.totals} dataDate={data.area.dataDate} />
      <UnitList units={data.units} onSelectUnit={onSelectUnit} />
      <ComparisonPanel
        entries={toComparisonEntries(data.units)}
        entityLabel="unit kerja"
        dataDate={data.area.dataDate}
        initialMetricId="kol2"
        excludedNote={describeExcludedUnits}
        onSelect={onSelectUnit}
      />
    </main>
  );
}
