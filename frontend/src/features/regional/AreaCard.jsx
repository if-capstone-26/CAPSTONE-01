import StatusBadge from "../../components/common/StatusBadge";
import { formatRupiah } from "../../utils/format";
import { getStatus } from "../../utils/status";
import MetricRow from "../area/MetricRow";
import { NO_TARGET_TEXT, describeAmount, describeRisk } from "../area/metricText";
import CkpnChange from "./CkpnChange";
import UnitStatusCounts from "./UnitStatusCounts";

export default function AreaCard({ area, onSelect }) {
  const { totals } = area;
  const [topIssue, ...otherIssues] = area.issues;
  const amounts = [
    { label: "DPK IWS", ...describeAmount(totals.dpkIws, {}) },
    { label: "DPK NWS", ...describeAmount(totals.dpkNws, {}) },
    { label: "Total OS", ...describeAmount(totals.totalOs, {}) },
  ];
  const risks = [
    { label: "KOL2", ...describeRisk(totals.kol2, { emptyNote: "tidak berlaku" }) },
    { label: "NPL", ...describeRisk(totals.npl, { emptyNote: "tidak berlaku" }) },
    {
      label: "CKPN",
      value: formatRupiah(totals.ckpn.value, { jtDigits: 1 }),
      tone: "text-slate-900",
      extra: <CkpnChange ckpn={totals.ckpn} />,
    },
  ];
  const missingTarget = amounts.some((metric) => metric.note === NO_TARGET_TEXT);

  return (
    <article className="relative flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <span className={`h-1 ${getStatus(area.status).bar}`} aria-hidden="true" />
      <button
        type="button"
        onClick={() => onSelect(area)}
        aria-label={`Lihat dashboard ${area.name}`}
        className="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
      />
      <div className="pointer-events-none relative flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">Area</span>
            <span className="text-slate-500">{area.unitStatus.total} unit kerja</span>
          </span>
          <StatusBadge level={area.status} size="sm" />
        </div>
        <h3 className="mt-1 text-base font-semibold text-bri-navy">{area.name}</h3>
        <div className="mt-3 min-h-11">
          <p className={`text-sm ${topIssue ? "text-slate-800" : "text-slate-500"}`}>
            {topIssue?.title ?? "Kinerja gabungan area dalam batas"}
          </p>
          {otherIssues.length > 0 && <p className="text-xs text-slate-500">+{otherIssues.length} metrik lain perlu perhatian</p>}
        </div>
        <div className="mb-3 mt-3">
          <UnitStatusCounts unitStatus={area.unitStatus} />
        </div>
        <div className="space-y-3 border-t border-slate-200 pt-3">
          <MetricRow metrics={amounts} />
          {missingTarget && <p className="-mt-2 text-xs text-slate-500">Target RKAP belum tersedia</p>}
          <MetricRow metrics={risks} />
        </div>
      </div>
    </article>
  );
}
