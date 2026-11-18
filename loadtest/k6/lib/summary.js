// End-of-test summary for the load phase only (setup traffic is tagged phase:setup and excluded).

/**
 * Sub-metrics are created only for keys named in thresholds. These "thresholds" never fail
 * (max >= 0, rate >= 0); they only expose the load-phase numbers. Real limits come after the baseline.
 */
export function reportingThresholds(endpoints) {
  const thresholds = {
    'http_req_duration{phase:load}': ['max>=0'],
    'http_req_failed{phase:load}': ['rate>=0'],
    'http_reqs{phase:load}': ['count>=0'],
    'setup_duration_ms': ['max>=0'],
  };
  for (const name of endpoints) {
    thresholds[`http_req_duration{phase:load,name:${name}}`] = ['max>=0'];
    thresholds[`http_req_failed{phase:load,name:${name}}`] = ['rate>=0'];
  }
  return thresholds;
}

const ms = (value) => (value === undefined ? '-' : `${value.toFixed(1)} ms`);
const pct = (value) => (value === undefined ? '-' : `${(value * 100).toFixed(2)}%`);

function row(label, duration, failed) {
  const v = duration ? duration.values : {};
  if (!v.max) return `${label.padEnd(42)}  not called`;
  return [
    label.padEnd(42),
    `p50 ${ms(v.med).padStart(10)}`,
    `p95 ${ms(v['p(95)']).padStart(10)}`,
    `p99 ${ms(v['p(99)']).padStart(10)}`,
    `err ${pct(failed && failed.values.rate).padStart(7)}`,
  ].join('  ');
}

export function loadSummary(scenario) {
  return (data) => {
    const m = data.metrics;
    const seconds = data.state.testRunDurationMs / 1000;
    const reqs = m['http_reqs{phase:load}'];
    const lines = [
      `scenario ${scenario}, mix ${__ENV.MIX || 'realistic'}, ${seconds.toFixed(0)} s`,
      `requests ${reqs ? reqs.values.count : 0}, ${reqs ? (reqs.values.count / seconds).toFixed(1) : 0} req/s (load phase)`,
      `setup ${m.setup_duration_ms ? ms(m.setup_duration_ms.values.max) : '-'} (not in the figures below)`,
      row('ALL (load phase)', m['http_req_duration{phase:load}'], m['http_req_failed{phase:load}']),
    ];
    for (const key of Object.keys(m).sort()) {
      const match = /^http_req_duration\{phase:load,name:(.+)\}$/.exec(key);
      if (match) lines.push(row(match[1], m[key], m[`http_req_failed{phase:load,name:${match[1]}}`]));
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const base = `/results/${scenario}-${__ENV.MIX || 'realistic'}-${stamp}`;
    return {
      stdout: `\n${lines.join('\n')}\n`,
      [`${base}.json`]: JSON.stringify(data, null, 1),
      [`${base}.txt`]: `${lines.join('\n')}\n`,
    };
  };
}
