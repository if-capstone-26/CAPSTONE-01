import AreaHeader from "./AreaHeader";
import AreaSummary from "./AreaSummary";
import UnitList from "./UnitList";

export default function AreaDashboard({ data, onSelectUnit, top }) {
  return (
    <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
      {top}
      <AreaHeader area={data.area} unitCount={data.totals.unitCount} />
      <AreaSummary totals={data.totals} dataDate={data.area.dataDate} />
      <UnitList units={data.units} onSelectUnit={onSelectUnit} />
    </main>
  );
}
