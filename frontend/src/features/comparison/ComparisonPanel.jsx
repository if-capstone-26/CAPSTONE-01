import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import Chip from "../../components/common/Chip";
import EmptyState from "../../components/common/EmptyState";
import { formatDate } from "../../utils/format";
import ComparisonRow, { ComparisonLegend } from "./ComparisonRow";
import { COLLAPSED_COUNT, COMPARISON_METRICS, TOTAL_SEGMENT, describeMetric, scaleFor, sortForMetric } from "./comparisonMetrics";

export default function ComparisonPanel({ entries, entityLabel, dataDate, onSelect, initialMetricId, excludedNote }) {
  const [metricId, setMetricId] = useState(initialMetricId ?? COMPARISON_METRICS[0].id);
  const [segment, setSegment] = useState(TOTAL_SEGMENT);
  const [expanded, setExpanded] = useState(false);

  const metric = COMPARISON_METRICS.find((item) => item.id === metricId);
  const available = excludedNote ? entries.filter((entry) => entry.totals[metric.id]?.value != null) : entries;
  const excludedCount = entries.length - available.length;
  const sorted = sortForMetric(available, metric);
  const collapsible = sorted.length > COLLAPSED_COUNT;
  const collapsed = collapsible && !expanded;
  const shown = collapsed ? sorted.slice(0, COLLAPSED_COUNT) : sorted;
  const scale = scaleFor(available, metric);
  const showMarker = metric.kind !== "target" || available.some((entry) => entry.totals[metric.id]?.target);
  const showSegmentPlaceholder = Boolean(metric.segments) && segment !== TOTAL_SEGMENT;
  const shownNote = collapsed ? ` Menampilkan ${COLLAPSED_COUNT} dari ${sorted.length} ${entityLabel}.` : "";
  const headingId = useId();

  function chooseMetric(id) {
    setMetricId(id);
    setSegment(TOTAL_SEGMENT);
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id={headingId} className="text-sm font-semibold text-slate-800">
            Perbandingan antar-{entityLabel}
          </h2>
          <p className="text-xs text-slate-500">
            {describeMetric(metric, available, entityLabel)}
            {shownNote}
          </p>
        </div>
        {dataDate && <p className="text-xs text-slate-500">Data {formatDate(dataDate)}</p>}
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div role="group" aria-label="Pilih metrik" className="flex flex-wrap gap-2">
          {COMPARISON_METRICS.map((item) => (
            <Chip key={item.id} active={item.id === metric.id} onClick={() => chooseMetric(item.id)}>
              {item.label}
            </Chip>
          ))}
        </div>

        {metric.segments && (
          <div role="group" aria-label="Pilih segmen" className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Segmen</span>
            {metric.segments.map((name) => (
              <Chip key={name} variant="soft" active={name === segment} onClick={() => setSegment(name)}>
                {name}
              </Chip>
            ))}
          </div>
        )}

        {showSegmentPlaceholder ? (
          <EmptyState
            message={`Data ${segment} per ${entityLabel} belum tersedia.`}
            actionLabel="Tampilkan Total"
            onAction={() => setSegment(TOTAL_SEGMENT)}
          />
        ) : (
          <>
            <ul className="space-y-3">
              {shown.map((entry) => (
                <li key={entry.code}>
                  <ComparisonRow entry={entry} metric={metric} scale={scale} dataDate={dataDate} onSelect={onSelect} />
                </li>
              ))}
            </ul>
            {collapsible && (
              <button
                type="button"
                onClick={() => setExpanded((current) => !current)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-bri-navy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bri-nusantara"
              >
                {expanded ? `Tampilkan ${COLLAPSED_COUNT} teratas` : `Lihat semua ${sorted.length} ${entityLabel}`}
                {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            )}
            {excludedCount > 0 && <p className="text-xs text-slate-500">{excludedNote(excludedCount)}</p>}
            <ComparisonLegend metric={metric} dataDate={dataDate} showMarker={showMarker} />
          </>
        )}
      </div>
    </section>
  );
}
