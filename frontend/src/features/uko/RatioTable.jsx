import ChangeText from "../../components/common/ChangeText";
import Panel from "../../components/common/Panel";
import { formatDate, formatPercent, formatPoin } from "../../utils/format";

/** Shows the ratio change for the active period, or why the ratio has no value. */
function RatioChange({ ratio, period }) {
  if (ratio.value == null) return <span className="text-slate-500">{ratio.note}</span>;
  const change = ratio.change[period.id];
  if (change == null) return <span className="text-slate-500">—</span>;
  return (
    <ChangeText
      change={change}
      label={formatPoin(change)}
      suffix={period.compareLabel}
      higherIsBetter={ratio.higherIsBetter}
    />
  );
}

export default function RatioTable({ ratios, asOf, period }) {
  return (
    <Panel title="Rasio keuangan" meta={`Data ${formatDate(asOf)}`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th scope="col" className="w-[40%] px-2 py-2 font-normal">Rasio</th>
              <th scope="col" className="w-[11%] px-2 py-2 font-normal">Nilai</th>
              <th scope="col" className="w-[23%] px-2 py-2 font-normal">Perubahan</th>
              <th scope="col" className="px-2 py-2 font-normal">Acuan</th>
            </tr>
          </thead>
          <tbody>
            {ratios.map((ratio) => (
              <tr key={ratio.id} className="border-b border-slate-100 last:border-0">
                <th scope="row" className="px-2 py-3 font-normal">
                  <span className="block font-semibold text-slate-800">{ratio.name}</span>
                  <span className="block text-xs text-slate-500">{ratio.description}</span>
                </th>
                <td className={`px-2 py-3 font-semibold ${ratio.value == null ? "text-slate-400" : "text-bri-navy"}`}>
                  {formatPercent(ratio.value)}
                </td>
                <td className="px-2 py-3">
                  <RatioChange ratio={ratio} period={period} />
                </td>
                <td className="px-2 py-3 text-slate-700">{ratio.reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
