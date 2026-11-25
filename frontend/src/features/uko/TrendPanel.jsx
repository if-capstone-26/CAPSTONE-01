import LineTrendChart from "../../components/charts/LineTrendChart";
import Chip, { ChipDivider } from "../../components/common/Chip";
import SegmentedToggle from "../../components/common/SegmentedToggle";
import { DPK_PRODUCTS, buildTrend, getLoanChips } from "./trendConfig";

const JENIS_OPTIONS = [
  { value: "IWS", label: "IWS" },
  { value: "NWS", label: "NWS" },
];

export default function TrendPanel({ charts, period, selection, onChange, hasCorporateFunds = true }) {
  const trend = buildTrend({ charts, periodId: period.id, selection, hasCorporateFunds });
  const loanChips = getLoanChips(charts);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-label="Grafik pergerakan">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-lg font-semibold text-bri-navy">{trend.title}</h2>
          {selection.metric === "dpk" && !hasCorporateFunds && (
            <span className="text-sm text-slate-500">IWS = NWS (tanpa dana korporasi)</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {trend.showJenisToggle && (
            <SegmentedToggle
              label="Jenis DPK"
              options={JENIS_OPTIONS}
              value={selection.jenis}
              onChange={(jenis) => onChange({ jenis })}
            />
          )}
          <span className="text-sm text-slate-600">
            {period.rangeLabel} · {period.density}
          </span>
        </div>
      </div>

      {selection.metric !== "ckpn" && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Kategori grafik">
          {selection.metric === "dpk" &&
            DPK_PRODUCTS.map((product) => (
              <Chip key={product} active={selection.product === product} onClick={() => onChange({ product })}>
                {product}
              </Chip>
            ))}
          {selection.metric === "loan" && (
            <>
              {loanChips.segments.map((sub) => (
                <Chip key={sub} active={selection.loanSub === sub} onClick={() => onChange({ loanSub: sub })}>
                  {sub}
                </Chip>
              ))}
              <ChipDivider />
              {loanChips.risks.map((sub) => (
                <Chip key={sub} active={selection.loanSub === sub} onClick={() => onChange({ loanSub: sub })}>
                  {sub}
                </Chip>
              ))}
            </>
          )}
        </div>
      )}

      <div className="mt-4">
        {trend.points.length ? (
          <LineTrendChart
            title={trend.title}
            points={trend.points}
            forecast={trend.forecast}
            axis={trend.axis}
            target={trend.target}
            targetLabel={trend.targetLabel}
            higherIsBetter={trend.higherIsBetter}
            color={trend.color}
            singleLegendLabel={trend.singleLegendLabel}
            formatTick={trend.formatTick}
            formatValue={trend.formatValue}
          />
        ) : (
          <p className="flex h-56 items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500">
            Data {selection.loanSub} belum tersedia.
          </p>
        )}
      </div>
    </section>
  );
}
