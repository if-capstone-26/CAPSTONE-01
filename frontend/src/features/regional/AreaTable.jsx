import StatusBadge from "../../components/common/StatusBadge";
import { formatRupiah } from "../../utils/format";
import { getStatus } from "../../utils/status";
import { AmountCell, RiskCell } from "../area/UnitTable";
import CkpnChange from "./CkpnChange";
import UnitStatusCounts from "./UnitStatusCounts";

const COLUMNS = ["Area", "Status unit kerja", "DPK IWS", "DPK NWS", "Total OS", "KOL2", "NPL", "CKPN", "Status area"];

export default function AreaTable({ areas, onSelect }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[1200px] text-left text-sm">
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
          {areas.map((area) => (
            <AreaRow key={area.code} area={area} onSelect={onSelect} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AreaRow({ area, onSelect }) {
  const { totals } = area;
  return (
    <tr className="border-b border-slate-100 last:border-0">
      <th scope="row" className="px-4 py-2.5 font-normal">
        <span className="flex items-stretch gap-3">
          <span className={`w-1 shrink-0 rounded-full ${getStatus(area.status).bar}`} aria-hidden="true" />
          <span>
            <button
              type="button"
              onClick={() => onSelect(area)}
              className="block text-left font-semibold text-bri-navy hover:underline focus-visible:outline-2 focus-visible:outline-bri-nusantara"
            >
              {area.name}
            </button>
            <span className="block text-xs text-slate-500">{area.unitStatus.total} unit kerja</span>
          </span>
        </span>
      </th>
      <td className="px-4 py-2.5">
        <UnitStatusCounts unitStatus={area.unitStatus} />
      </td>
      <AmountCell item={totals.dpkIws} />
      <AmountCell item={totals.dpkNws} />
      <AmountCell item={totals.totalOs} />
      <RiskCell item={totals.kol2} />
      <RiskCell item={totals.npl} />
      <td className="px-4 py-2.5">
        <span className="block font-semibold text-slate-900">{formatRupiah(totals.ckpn.value, { jtDigits: 1 })}</span>
        <CkpnChange ckpn={totals.ckpn} className="text-xs" />
      </td>
      <td className="px-4 py-2.5">
        <StatusBadge level={area.status} size="sm" />
      </td>
    </tr>
  );
}
