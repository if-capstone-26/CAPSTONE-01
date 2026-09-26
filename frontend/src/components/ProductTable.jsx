import {
  formatRupiah,
  getAchievement,
  getAchievementTone,
} from "../utils/format";

const toneClasses = {
  good: { badge: "bg-green-100 text-green-700", bar: "bg-green-500" },
  warning: { badge: "bg-amber-100 text-amber-700", bar: "bg-amber-400" },
  danger: { badge: "bg-red-100 text-red-700", bar: "bg-red-500" },
};

export default function ProductTable({ groups }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-lg font-semibold text-blue-900">
        Capaian per produk
      </h2>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pl-2 font-normal">Produk</th>
              <th className="py-2 font-normal">Realisasi</th>
              <th className="py-2 font-normal">Target</th>
              <th className="py-2 font-normal" colSpan={2}>
                Capaian
              </th>
            </tr>
          </thead>

          {groups.map((group) => (
            <ProductGroup key={group.id} group={group} />
          ))}
        </table>
      </div>
    </section>
  );
}

function ProductGroup({ group }) {
  const totalActual = group.items.reduce((sum, item) => sum + item.actual, 0);
  const totalTarget = group.items.reduce((sum, item) => sum + item.target, 0);

  return (
    <tbody>
      <tr>
        <td colSpan={5} className="pb-1 pl-2 pt-3 font-semibold text-slate-800">
          {group.label}
        </td>
      </tr>

      {group.items.map((item) => (
        <ProductRow key={item.id} item={item} />
      ))}

      <tr className="bg-slate-50 font-semibold text-blue-900">
        <td className="py-1.5 pl-2">{group.subtotalLabel}</td>
        <td>{formatRupiah(totalActual, "M")}</td>
        <td>{formatRupiah(totalTarget, "M")}</td>
        <td colSpan={2}>{getAchievement(totalActual, totalTarget)}%</td>
      </tr>
    </tbody>
  );
}

function ProductRow({ item }) {
  const percent = getAchievement(item.actual, item.target);
  const tone = toneClasses[getAchievementTone(percent)];

  return (
    <tr className="border-b border-slate-100">
      <td className="py-1.5 pl-2 text-slate-800">{item.name}</td>
      <td>{formatRupiah(item.actual, "jt")}</td>
      <td>{formatRupiah(item.target, "jt")}</td>
      <td className="w-16">
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${tone.badge}`}>
          {percent}%
        </span>
      </td>
      <td className="w-2/5 pr-2">
        <div
          className="h-1.5 rounded-full bg-slate-100"
          role="progressbar"
          aria-label={`Capaian ${item.name}`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-1.5 rounded-full ${tone.bar}`}
            style={{ width: `${Math.min(percent, 100)}%` }}
          />
        </div>
      </td>
    </tr>
  );
}