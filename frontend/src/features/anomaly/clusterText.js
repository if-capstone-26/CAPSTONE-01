const URGENCY = {
  critical: { label: "Perlu tindakan segera", dot: "bg-red-600", bar: "bg-red-600", text: "text-red-700" },
  warning: { label: "Perlu dipantau", dot: "bg-amber-500", bar: "bg-amber-500", text: "text-amber-800" },
  info: { label: "Dalam rentang wajar", dot: "bg-green-600", bar: "bg-green-600", text: "text-green-700" },
};

const METRICS = {
  cir: {
    label: "CIR tinggi",
    description: "beban non-bunga dibanding pendapatan bunga bersih jauh di atas sebagian besar unit kerja lain.",
  },
  coc: {
    label: "CoC tinggi",
    description: "beban CKPN dibanding outstanding kredit jauh di atas sebagian besar unit kerja lain.",
  },
  cof: { label: "CoF tinggi", description: "beban bunga dibanding DPK jauh di atas sebagian besar unit kerja lain." },
  bopo: {
    label: "BOPO tinggi",
    description: "beban operasional dibanding pendapatan operasional jauh di atas sebagian besar unit kerja lain.",
  },
  ckpn: {
    label: "CKPN naik",
    description: "kenaikan beban CKPN 90 hari terakhir dibanding 180 hari sebelumnya jauh di atas sebagian besar unit kerja lain.",
  },
  dpk: {
    label: "DPK turun",
    description:
      "pertumbuhan saldo DPK 30 hari terakhir dibanding periode yang sama tahun lalu jauh di bawah sebagian besar unit kerja lain.",
  },
  kredit: {
    label: "Kredit turun",
    description:
      "pertumbuhan outstanding kredit 30 hari terakhir dibanding periode yang sama tahun lalu jauh di bawah sebagian besar unit kerja lain.",
  },
};

export const NORMAL_CLUSTER_TEXT =
  "Metrik unit kerja di klaster ini masih dalam rentang wajar dibanding unit kerja lain. Metrik yang tetap menyimpang ditandai pada unitnya.";

export function getUrgency(urgency) {
  return URGENCY[urgency] ?? URGENCY.info;
}

export function metricLabel(id) {
  return METRICS[id]?.label ?? id.toUpperCase();
}

export function describeMetrics(ids) {
  return ids.filter((id) => METRICS[id]).map((id) => `${METRICS[id].label}: ${METRICS[id].description}`);
}

export function describeCluster(anomalies) {
  return anomalies.length ? describeMetrics(anomalies) : [NORMAL_CLUSTER_TEXT];
}
