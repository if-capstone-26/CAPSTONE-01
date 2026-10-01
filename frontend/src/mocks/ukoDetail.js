export const ukoDetail = {
  uko: {
    code: "UKO001",
    name: "BRI Unit Kediri Kota",
    area: "Area Kediri",
    region: "Regional Jatim",
    dataAsOf: "2026-09-08T06:00:00+07:00",
  },

  user: {
    name: "Budi Santoso",
    role: "Pimpinan UKO",
  },

  period: {
    active: "7d",
    options: [
      { id: "7d", label: "7 hari" },
      { id: "mtd", label: "Bulan berjalan" },
      { id: "ytd", label: "Tahun berjalan" },
    ],
    rangeLabel: "2 – 8 Sep",
    compareLabel: "vs 7 hari sebelumnya",
  },

  status: {
    level: "warning", // "info" | "warning" | "critical"
    label: "Perlu perhatian",
    activeAlerts: 1,
  },

  alerts: [
    {
      id: "dpk-drop",
      severity: "critical",
      title: "Saldo simpanan menurun: terdeteksi 6 Sep",
      description:
        "Penarikan nasabah melebihi setoran selama 3 hari berturut-turut (6 – 8 Sep)",
    },
  ],

  kpis: [
    {
      id: "credit",
      label: "Capaian target kredit",
      value: 86,
      unit: "percent",
      change: 2.1,
      changeUnit: "pp",
      higherIsBetter: true,
      actual: 1_030_000_000,
      target: 1_200_000_000,
    },
    {
      id: "cir",
      label: "CIR",
      value: 72,
      unit: "percent",
      change: 4,
      changeUnit: "pp",
      higherIsBetter: false,
      targetMax: 65,
    },
    {
      id: "ckpn",
      label: "CKPN",
      value: 48_000_000,
      unit: "rupiah",
      change: 0.5,
      changeUnit: "percent",
      higherIsBetter: false,
      targetMax: 50_000_000,
    },
    {
      id: "dpk",
      label: "DPK",
      value: 1_420_000_000,
      unit: "rupiah",
      change: -12,
      changeUnit: "percent",
      higherIsBetter: true,
      actual: 1_420_000_000,
      target: 1_800_000_000,
    },
  ],

  defaultTrend: "dpk",
  trends: {
    dpk: {
      title: "Pergerakan DPK harian",
      unit: "rupiah",
      target: 1_800_000_000,
      points: [
        { date: "2026-09-02", value: 1_600_000_000, anomaly: false },
        { date: "2026-09-03", value: 1_620_000_000, anomaly: false },
        { date: "2026-09-04", value: 1_610_000_000, anomaly: false },
        { date: "2026-09-05", value: 1_660_000_000, anomaly: false },
        { date: "2026-09-06", value: 1_550_000_000, anomaly: true },
        { date: "2026-09-07", value: 1_490_000_000, anomaly: true },
        { date: "2026-09-08", value: 1_420_000_000, anomaly: true },
      ],
    },
    credit: {
      title: "Pergerakan capaian kredit harian",
      unit: "percent",
      target: 100,
      points: [
        { date: "2026-09-02", value: 83.9, anomaly: false },
        { date: "2026-09-03", value: 84.3, anomaly: false },
        { date: "2026-09-04", value: 84.6, anomaly: false },
        { date: "2026-09-05", value: 85.0, anomaly: false },
        { date: "2026-09-06", value: 85.4, anomaly: false },
        { date: "2026-09-07", value: 85.7, anomaly: false },
        { date: "2026-09-08", value: 86.0, anomaly: false },
      ],
    },
    cir: {
      title: "Pergerakan CIR harian",
      unit: "percent",
      target: 65,
      points: [
        { date: "2026-09-02", value: 68, anomaly: true },
        { date: "2026-09-03", value: 69, anomaly: true },
        { date: "2026-09-04", value: 69, anomaly: true },
        { date: "2026-09-05", value: 70, anomaly: true },
        { date: "2026-09-06", value: 71, anomaly: true },
        { date: "2026-09-07", value: 72, anomaly: true },
        { date: "2026-09-08", value: 72, anomaly: true },
      ],
    },
    ckpn: {
      title: "Pergerakan CKPN harian",
      unit: "rupiah",
      target: 50_000_000,
      points: [
        { date: "2026-09-02", value: 47_700_000, anomaly: false },
        { date: "2026-09-03", value: 47_800_000, anomaly: false },
        { date: "2026-09-04", value: 47_800_000, anomaly: false },
        { date: "2026-09-05", value: 47_900_000, anomaly: false },
        { date: "2026-09-06", value: 47_900_000, anomaly: false },
        { date: "2026-09-07", value: 48_000_000, anomaly: false },
        { date: "2026-09-08", value: 48_000_000, anomaly: false },
      ],
    },
  },

  productGroups: [
    {
      id: "credit",
      label: "Kredit",
      subtotalLabel: "Subtotal kredit",
      items: [
        { id: "kur-mikro", name: "KUR Mikro", actual: 620_000_000, target: 700_000_000 },
        { id: "kupedes", name: "Kupedes", actual: 410_000_000, target: 500_000_000 },
      ],
    },
    {
      id: "savings",
      label: "Simpanan",
      subtotalLabel: "Subtotal simpanan (DPK)",
      items: [
        { id: "simpedes", name: "Tabungan Simpedes", actual: 810_000_000, target: 1_000_000_000 },
        { id: "giro", name: "Giro", actual: 410_000_000, target: 500_000_000 },
        { id: "deposito", name: "Deposito", actual: 200_000_000, target: 300_000_000 },
      ],
    },
  ],

  analysis: {
    generatedAt: "2026-09-08",
    rootCause:
      "Penarikan tabungan terpusat pada 5 nasabah besar sejak 6 Sep, menekan DPK 12% menjadi 1,42 M.",
    attention:
      "Biaya operasional naik 18% sementara pendapatan datar, mendorong CIR ke 72%, melewati batas maksimum 65%.",
  },

  recommendations: {
    generatedAt: "2026-09-08",
    items: [
      { id: "rec-1", text: "Hubungi 5 nasabah dengan penarikan terbesar minggu ini" },
      { id: "rec-2", text: "Tawarkan deposito ke nasabah prioritas untuk menahan dana" },
      { id: "rec-3", text: "Tinjau jadwal lembur pada jam dengan transaksi rendah" },
      { id: "rec-4", text: "Adakan program hadiah tabungan untuk nasabah baru bulan ini" },
      { id: "rec-5", text: "Evaluasi biaya operasional non-esensial seperti ATK dan listrik" },
    ],
    selectedIds: [],
  },
};