import StatusBadge from "../../components/common/StatusBadge";
import { getStatus } from "../../utils/status";
import { describeAmount, describeRisk } from "./metricText";

const COLUMNS = ["Nama uker", "Kode uker", "DPK IWS", "DPK NWS", "Total OS", "KOL2", "NPL", "Status umum"];

export default function UnitTable({ units, onSelect }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[1040px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className="px-4 py-3 font-normal">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => (
            <UnitRow key={unit.code} unit={unit} onSelect={onSelect} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UnitRow({ unit, onSelect }) {
  return (
    <tr className="border-b border-slate-100 last:border-0">
      <th scope="row" className="px-4 py-2.5 font-normal">
        <span className="flex items-stretch gap-3">
          <span className={`w-1 shrink-0 rounded-full ${getStatus(unit.status).bar}`} aria-hidden="true" />
          <span>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(unit)}
                className="block text-left font-semibold text-bri-navy hover:underline focus-visible:outline-2 focus-visible:outline-bri-nusantara"
              >
                {unit.name}
              </button>
            ) : (
              <span className="block font-semibold text-bri-navy">{unit.name}</span>
            )}
            <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{unit.typeLabel}</span>
          </span>
        </span>
      </th>
      <td className="px-4 py-2.5 text-slate-700">{unit.code}</td>
      <AmountCell item={unit.dpkIws} />
      <AmountCell item={unit.dpkNws} />
      <AmountCell item={unit.totalOs} emptyNote="Tidak ada pinjaman" />
      <RiskCell item={unit.kol2} />
      <RiskCell item={unit.npl} />
      <td className="px-4 py-2.5">
        <StatusBadge level={unit.status} size="sm" />
      </td>
    </tr>
  );
}

export function AmountCell({ item, emptyNote }) {
  const text = describeAmount(item, { emptyNote });
  return (
    <td className="px-4 py-2.5">
      <span className={`block font-semibold ${text.muted ? "text-slate-400" : "text-slate-900"}`}>{text.amount ?? text.value}</span>
      {text.achievementNote && <span className={`block text-xs ${text.tone}`}>{text.achievementNote}</span>}
      {text.muted && <span className="block text-xs text-slate-500">{text.note}</span>}
    </td>
  );
}

export function RiskCell({ item }) {
  const text = describeRisk(item, { emptyNote: "tidak berlaku" });
  return (
    <td className="px-4 py-2.5">
      <span className={`block font-semibold ${text.muted ? "text-slate-400" : text.tone}`}>{text.value}</span>
      <span className="block text-xs text-slate-500">{text.note}</span>
    </td>
  );
}
