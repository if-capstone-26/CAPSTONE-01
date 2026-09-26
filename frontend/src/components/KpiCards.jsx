import {
  ArrowDown,
  ArrowUp,
  Coins,
  ReceiptText,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { formatChange, formatKpiNote, formatKpiValue } from "../utils/format";

const kpiIcons = {
  credit: Coins,
  cir: ReceiptText,
  ckpn: TrendingUp,
  dpk: Wallet,
};

export default function KpiCards({ kpis, selectedId, onSelect }) {
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard
            key={kpi.id}
            kpi={kpi}
            isSelected={kpi.id === selectedId}
            onSelect={() => onSelect(kpi.id)}
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Klik kartu untuk mengganti metrik pada grafik di bawah
      </p>
    </div>
  );
}

function KpiCard({ kpi, isSelected, onSelect }) {
  const Icon = kpiIcons[kpi.id] ?? TrendingUp;
  const isUp = kpi.change > 0;
  const isGood = isUp === kpi.higherIsBetter;
  const ChangeIcon = isUp ? ArrowUp : ArrowDown;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={`rounded-lg border bg-white p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
        isSelected
          ? "border-blue-600 ring-1 ring-blue-600"
          : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-700">
          <Icon size={18} />
        </span>
        <span className="text-sm font-medium text-slate-800">{kpi.label}</span>
      </div>

      <p className="mt-2 text-3xl font-bold text-blue-900">
        {formatKpiValue(kpi.value, kpi.unit)}
      </p>

      <p
        className={`mt-1 flex items-center gap-1 text-sm font-medium ${
          isGood ? "text-green-600" : "text-red-600"
        }`}
      >
        <ChangeIcon size={14} aria-hidden="true" />
        <span className="sr-only">{isUp ? "Naik" : "Turun"}</span>
        {formatChange(kpi.change, kpi.changeUnit)}
      </p>

      <p className="mt-1 text-xs text-slate-500">{formatKpiNote(kpi)}</p>
    </button>
  );
}