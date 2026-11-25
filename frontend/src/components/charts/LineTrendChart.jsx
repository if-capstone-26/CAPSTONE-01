import { useState } from "react";
import useElementWidth from "../../hooks/useElementWidth";
import { MOVE_STROKE, getMove } from "../../utils/trend";
import ChartLegend from "./ChartLegend";

const HEIGHT = 224;
const PLOT_TOP = 8;
const PLOT_BOTTOM = 194;
const PLOT_LEFT = 72;
const PLOT_RIGHT_PAD = 16;
const TICKS = 5;
const RING = "#1d293d";
const GRID = "#e2e8f0";
const TARGET = "#90a1b9";
const FORECAST = "#7c3aed";
const MIN_LABEL_GAP = 56;

export default function LineTrendChart({
  title,
  points,
  forecast = null,
  axis,
  target = null,
  targetLabel = "Target RKAP",
  higherIsBetter = true,
  color = null,
  singleLegendLabel,
  formatTick,
  formatValue,
}) {
  const [containerRef, width] = useElementWidth(1000);
  const [activeIndex, setActiveIndex] = useState(null);

  const [min, max] = axis;
  const labels = points.map((point) => point.label).concat(forecast ? [forecast.label] : []);
  const slots = labels.length;
  const forecastIndex = forecast ? points.length : null;
  const plotRight = Math.max(PLOT_LEFT + 1, width - PLOT_RIGHT_PAD);
  const step = slots > 1 ? (plotRight - PLOT_LEFT) / (slots - 1) : 0;
  const x = (index) => PLOT_LEFT + index * step;
  const y = (value) => PLOT_BOTTOM - ((value - min) / (max - min)) * (PLOT_BOTTOM - PLOT_TOP);

  const moves = points.map((point, index) =>
    index === 0 ? null : getMove(points[index - 1].value, point.value, higherIsBetter)
  );
  const strokeFor = (move) => color ?? (move ? MOVE_STROKE[move] : MOVE_STROKE.same);
  const labelEvery = step ? Math.max(1, Math.ceil(MIN_LABEL_GAP / step)) : 1;
  const showLabel = (index) => (slots - 1 - index) % labelEvery === 0;
  const ticks = Array.from({ length: TICKS }, (_, index) => min + ((max - min) * index) / (TICKS - 1));

  function handleMove(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    if (!step) return setActiveIndex(0);
    const index = Math.round((pointerX - PLOT_LEFT) / step);
    setActiveIndex(Math.min(slots - 1, Math.max(0, index)));
  }

  const activeIsForecast = activeIndex != null && activeIndex === forecastIndex;
  const active = activeIsForecast ? forecast : activeIndex != null ? points[activeIndex] : null;

  return (
    <div>
      <div ref={containerRef} className="relative" style={{ height: HEIGHT }}>
        <svg
          width="100%"
          height={HEIGHT}
          role="img"
          aria-label={title}
          onMouseMove={handleMove}
          onMouseLeave={() => setActiveIndex(null)}
          className="block overflow-visible"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PLOT_LEFT} x2={plotRight} y1={y(tick)} y2={y(tick)} stroke={GRID} />
              <text x={PLOT_LEFT - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-slate-500 text-xs">
                {formatTick(tick)}
              </text>
            </g>
          ))}

          {labels.map((label, index) =>
            showLabel(index) ? (
              <text
                key={`label-${index}`}
                x={x(index)}
                y={PLOT_BOTTOM + 18}
                textAnchor="middle"
                className={index === forecastIndex ? "fill-violet-700 text-xs" : "fill-slate-500 text-xs"}
              >
                {label}
              </text>
            ) : null
          )}

          {target != null && target >= min && target <= max && (
            <line x1={PLOT_LEFT} x2={plotRight} y1={y(target)} y2={y(target)} stroke={TARGET} strokeDasharray="4 4" />
          )}

          {forecast && points.length > 0 && (
            <ForecastMarks
              fromX={x(points.length - 1)}
              fromY={y(points.at(-1).value)}
              toX={x(forecastIndex)}
              valueY={y(forecast.value)}
              lowerY={y(forecast.lower)}
              upperY={y(forecast.upper)}
              active={activeIsForecast}
            />
          )}

          {points.slice(1).map((point, index) => (
            <line
              key={`seg-${point.label}`}
              x1={x(index)}
              y1={y(points[index].value)}
              x2={x(index + 1)}
              y2={y(point.value)}
              stroke={strokeFor(moves[index + 1])}
              strokeWidth={2}
              strokeLinecap="round"
            />
          ))}

          {active && (
            <line x1={x(activeIndex)} x2={x(activeIndex)} y1={PLOT_TOP} y2={PLOT_BOTTOM} stroke={GRID} strokeWidth={1} />
          )}

          {points.map((point, index) =>
            point.anomaly ? (
              <circle key={`pt-${point.label}`} cx={x(index)} cy={y(point.value)} r={5} fill="white" stroke={RING} strokeWidth={2} />
            ) : (
              <circle
                key={`pt-${point.label}`}
                cx={x(index)}
                cy={y(point.value)}
                r={activeIndex === index ? 5 : 4}
                fill={activeIndex === index ? RING : strokeFor(moves[index])}
              />
            )
          )}
        </svg>

        {active && (
          <ChartTooltip
            left={x(activeIndex)}
            top={y(active.value)}
            alignLeft={x(activeIndex) > width - 180}
            below={y(active.value) < HEIGHT / 2}
            label={activeIsForecast ? `Prediksi ${active.label}` : active.label}
            value={formatValue(active.value)}
            range={activeIsForecast ? `${formatValue(active.lower)} – ${formatValue(active.upper)}` : null}
          />
        )}
      </div>

      <ChartLegend
        moves={moves}
        hasTarget={target != null}
        targetLabel={targetLabel}
        hasForecast={Boolean(forecast)}
        forecastColor={FORECAST}
        single={color ? { color, label: singleLegendLabel } : null}
      />

      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((point) => (
            <tr key={point.label}>
              <th scope="row">{point.label}</th>
              <td>
                {formatValue(point.value)}
                {point.anomaly ? " (di luar kebiasaan)" : ""}
              </td>
            </tr>
          ))}
          {forecast && (
            <tr>
              <th scope="row">{forecast.label} (prediksi)</th>
              <td>
                {formatValue(forecast.value)}, rentang {formatValue(forecast.lower)} – {formatValue(forecast.upper)}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Draws the t+1 range as a cone from the last real point, a dashed path to the forecast and its hollow marker. */
function ForecastMarks({ fromX, fromY, toX, valueY, lowerY, upperY, active }) {
  return (
    <g aria-hidden="true">
      <polygon points={`${fromX},${fromY} ${toX},${upperY} ${toX},${lowerY}`} fill={FORECAST} fillOpacity={0.12} />
      <line x1={toX} x2={toX} y1={upperY} y2={lowerY} stroke={FORECAST} strokeOpacity={0.5} strokeWidth={1.5} />
      <line
        x1={fromX}
        y1={fromY}
        x2={toX}
        y2={valueY}
        stroke={FORECAST}
        strokeWidth={2}
        strokeDasharray="5 4"
        strokeLinecap="round"
      />
      <circle cx={toX} cy={valueY} r={active ? 5 : 4} fill="white" stroke={FORECAST} strokeWidth={2} />
    </g>
  );
}

function ChartTooltip({ left, top, alignLeft, below, label, value, range }) {
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md"
      style={{
        left: alignLeft ? undefined : left + 12,
        right: alignLeft ? `calc(100% - ${left - 12}px)` : undefined,
        top: below ? top + 12 : undefined,
        bottom: below ? undefined : HEIGHT - top + 12,
      }}
    >
      <p className="text-sm font-semibold text-slate-800">{label}</p>
      <p className="whitespace-nowrap text-sm text-slate-700">Nilai : {value}</p>
      {range && <p className="whitespace-nowrap text-sm text-slate-700">Rentang 80% : {range}</p>}
    </div>
  );
}
