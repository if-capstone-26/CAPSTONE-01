import Panel from "../../components/common/Panel";
import { ErrorRetry, SkeletonLines } from "../../components/common/AsyncState";
import { formatShortDate } from "../../utils/format";

const ROWS = [
  { key: "prioritas", label: "Prioritas", dot: "bg-red-600" },
  { key: "masihAman", label: "Masih aman", dot: "bg-green-600" },
  { key: "perluDiperhatikan", label: "Perlu diperhatikan", dot: "bg-amber-600" },
];

export default function ConditionSummary({ state, summary, onRetry }) {
  const meta = state === "ready" ? `dihasilkan sistem · ${formatShortDate(summary.generatedAt)}` : state === "error" ? "gagal dimuat" : "sedang diproses";
  return (
    <Panel title="Ringkasan kondisi" meta={meta} aria-busy={state === "loading"}>
      {state === "loading" && (
        <div className="space-y-3">
          <SkeletonLines widths={["100%", "92%", "60%"]} />
          <p className="text-xs text-slate-500">Sedang menyusun ringkasan…</p>
        </div>
      )}
      {state === "error" && (
        <ErrorRetry message="Ringkasan belum bisa dibuat. Coba muat ulang beberapa saat lagi." onRetry={onRetry} />
      )}
      {state === "ready" && (
        <dl className="space-y-2">
          {ROWS.map((row) => (
            <div key={row.key} className="grid gap-1 text-sm sm:grid-cols-[180px_1fr] sm:gap-4">
              <dt className="flex items-center gap-2 font-semibold text-slate-800">
                <span className={`h-2 w-2 rounded-full ${row.dot}`} aria-hidden="true" />
                {row.label}
              </dt>
              <dd className="text-slate-700">{summary[row.key]}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
