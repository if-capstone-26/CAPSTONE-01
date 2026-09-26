import { Check, Sun, TriangleAlert } from "lucide-react";
import { formatShortDate } from "../utils/format";

export default function AnalysisPanel({ analysis }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold text-blue-900">
          Analisis dan saran tindakan
        </h2>
        <span className="text-xs text-slate-500">
          dihasilkan sistem · {formatShortDate(analysis.generatedAt)}
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-3 md:divide-x md:divide-slate-200">
        <AnalysisItem
          icon={<TriangleAlert size={16} />}
          iconClass="bg-red-600 text-white"
          title="Akar masalah"
        >
          <p>{analysis.rootCause}</p>
        </AnalysisItem>

        <AnalysisItem
          icon={<Sun size={22} />}
          iconClass="text-amber-500"
          title="Perlu diperhatikan"
        >
          <p>{analysis.attention}</p>
        </AnalysisItem>

        <AnalysisItem
          icon={<Check size={16} />}
          iconClass="bg-green-600 text-white"
          title="Saran tindakan"
        >
          <ol className="list-decimal space-y-1 pl-4">
            {analysis.actions.map((action) => (
              <li key={action}>{action}</li>
            ))}
          </ol>
        </AnalysisItem>
      </div>
    </section>
  );
}

function AnalysisItem({ icon, iconClass, title, children }) {
  return (
    <div className="flex gap-3 md:px-6 md:first:pl-0 md:last:pr-0">
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${iconClass}`}
      >
        {icon}
      </span>
      <div className="text-sm text-slate-600">
        <h3 className="mb-1 font-semibold text-blue-900">{title}</h3>
        {children}
      </div>
    </div>
  );
}