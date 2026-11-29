import { getStatus } from "../../utils/status";

const TREND_LABEL = { improving: "membaik", stable: "stabil", worsening: "memburuk" };

function LevelBadge({ level }) {
  if (!level) return null;
  const status = getStatus(level);
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${status.badge}`}>{status.label}</span>;
}

/** Why a recommendation was given: LLM urgency and metric insights, or the catalog text for rule-based items. */
export default function RecommendationDetails({ id, item }) {
  const { details, body } = item;
  return (
    <div id={id} className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
      {details ? (
        <>
          <p className="flex items-center gap-2 font-medium text-slate-800">
            Urgensi <LevelBadge level={details.level} />
          </p>
          {details.metrics.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {details.metrics.map((metric) => (
                <li key={metric.key}>
                  <span className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                    {metric.label}
                    <LevelBadge level={metric.level} />
                    {metric.trend && <span className="font-normal text-slate-500">· {TREND_LABEL[metric.trend] ?? metric.trend}</span>}
                  </span>
                  <span className="block text-slate-600">{metric.insight}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="whitespace-pre-line">{body || "Detail rekomendasi belum tersedia."}</p>
      )}
    </div>
  );
}
