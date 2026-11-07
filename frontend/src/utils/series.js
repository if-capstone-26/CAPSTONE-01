const TICK_STEPS = 4;
const NICE_FACTORS = [1, 2, 2.5, 5, 10];

export function sumSeries(...lists) {
  return lists[0].map((point, index) => ({
    date: point.date,
    value: lists.reduce((total, list) => total + list[index].value, 0),
    anomaly: false,
  }));
}

export function resample(values, dates) {
  if (dates.length === 1) return [{ date: dates[0], value: values.at(-1), anomaly: false }];
  return dates.map((date, index) => {
    const position = (index / (dates.length - 1)) * (values.length - 1);
    const lower = Math.floor(position);
    const upper = Math.min(values.length - 1, lower + 1);
    const ratio = position - lower;
    return { date, value: values[lower] + (values[upper] - values[lower]) * ratio, anomaly: false };
  });
}

function niceStep(rawStep) {
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  return NICE_FACTORS.find((factor) => factor * magnitude >= rawStep) * magnitude;
}

export function niceAxis(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.1 || 1;
  let step = niceStep(span / TICK_STEPS);
  let low = Math.floor(min / step) * step;
  while (low + step * TICK_STEPS < max) {
    step = niceStep(step * 1.01);
    low = Math.floor(min / step) * step;
  }
  return [low, low + step * TICK_STEPS];
}
