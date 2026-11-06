const M = (value) => Math.round(value * 1_000_000_000);
const JT = (value) => Math.round(value * 1_000_000);

const MTD_DATES = [
  "2026-09-01",
  "2026-09-02",
  "2026-09-03",
  "2026-09-04",
  "2026-09-05",
  "2026-09-06",
  "2026-09-07",
  "2026-09-08",
];
const YTD_DATES = [
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
];
const DAILY_ANOMALY = ["2026-09-06", "2026-09-07", "2026-09-08"];
const MONTHLY_ANOMALY = ["2026-09"];

function points(dates, values, anomalies = []) {
  return dates.map((date, index) => ({
    date,
    value: values[index],
    anomaly: anomalies.includes(date),
  }));
}

function metric({ unit, target = null, mtd, ytd, axis, anomalies = true }) {
  const mtdPoints = points(MTD_DATES, mtd, anomalies ? DAILY_ANOMALY : []);
  return {
    unit,
    target,
    periods: {
      "7d": { axis: axis.daily, points: mtdPoints.slice(1) },
      mtd: { axis: axis.daily, points: mtdPoints },
      ytd: { axis: axis.ytd, points: points(YTD_DATES, ytd, anomalies ? MONTHLY_ANOMALY : []) },
    },
  };
}

const tabungan = metric({
  unit: "rupiah",
  target: JT(1000),
  mtd: [890, 900, 910, 900, 920, 860, 830, 810].map(JT),
  ytd: [740, 760, 780, 800, 830, 860, 890, 880, 810].map(JT),
  axis: { daily: [JT(800), JT(1000)], ytd: [JT(720), JT(1040)] },
});

const kediriKota = {
  unit: {
    code: "UKO001",
    name: "BRI Unit Kediri Kota",
    type: "UNIT",
    area: "Area Kediri",
    region: "Regional Jatim",
    hasLoans: true,
    dataDate: "2026-09-08",
    updatedAt: "2026-09-09T06:00:00+07:00",
  },
  status: { level: "kritis", activeAlerts: 3 },
  alerts: [
    {
      id: "dpk-iws",
      level: "kritis",
      title: "DPK IWS 78,9% dari target RKAP",
      description: "Turun 12% dalam 7 hari; di luar kebiasaan sejak 6 Sep.",
    },
    {
      id: "dpk-nws",
      level: "kritis",
      title: "DPK NWS 83,4% dari target RKAP",
      description: "Tabungan dan giro ritel turun 11% dalam 7 hari.",
    },
    {
      id: "total-os",
      level: "peringatan",
      title: "Total OS 85,8% dari target RKAP",
      description: "Pinjaman Konsumer baru 83,3% dari target RKAP.",
    },
  ],
  periods: [
    { id: "7d", label: "7 hari", rangeLabel: "2 – 8 Sep", compareLabel: "perubahan dalam 7 hari", density: "harian" },
    { id: "mtd", label: "Bulan berjalan", rangeLabel: "1 – 8 Sep", compareLabel: "vs akhir Agustus", density: "harian" },
    { id: "ytd", label: "Tahun berjalan", rangeLabel: "Jan – Sep 2026", compareLabel: "vs tahun lalu", density: "bulanan" },
  ],
  kpis: {
    dpk: {
      value: M(1.42),
      target: M(1.8),
      status: "kritis",
      change: { "7d": -12, mtd: -9, ytd: 5 },
    },
    totalOs: {
      value: M(1.03),
      target: M(1.2),
      status: "peringatan",
      change: { "7d": 2.1, mtd: 2.8, ytd: 12 },
      risks: [
        { id: "KOL2", value: 3.1, max: 5, status: "normal" },
        { id: "NPL", value: 2.2, max: 3, status: "normal" },
      ],
    },
    ckpn: {
      value: JT(44.2),
      change: JT(5.7),
      compareLabel: "vs periode sama tahun lalu",
      sinceLabel: "Total sejak 1 Jan 2026",
    },
  },
  charts: {
    dpk: {
      IWS: {
        Total: metric({
          unit: "rupiah",
          target: M(1.8),
          mtd: [1.58, 1.61, 1.62, 1.61, 1.66, 1.55, 1.49, 1.42].map(M),
          ytd: [1.32, 1.36, 1.4, 1.45, 1.5, 1.56, 1.61, 1.56, 1.42].map(M),
          axis: { daily: [M(1.4), M(1.8)], ytd: [M(1.2), M(1.8)] },
        }),
        Tabungan: tabungan,
        Giro: metric({
          unit: "rupiah",
          target: JT(500),
          mtd: [450, 470, 470, 480, 500, 470, 450, 410].map(JT),
          ytd: [380, 390, 410, 430, 440, 460, 480, 445, 410].map(JT),
          axis: { daily: [JT(400), JT(500)], ytd: [JT(360), JT(520)] },
        }),
        Deposito: metric({
          unit: "rupiah",
          target: JT(300),
          mtd: [240, 240, 240, 230, 240, 220, 210, 200].map(JT),
          ytd: [200, 210, 210, 220, 230, 240, 240, 235, 200].map(JT),
          axis: { daily: [JT(200), JT(300)], ytd: [JT(200), JT(300)] },
          anomalies: false,
        }),
        CASA: metric({
          unit: "rupiah",
          target: M(1.5),
          mtd: [1.34, 1.37, 1.38, 1.38, 1.42, 1.33, 1.28, 1.22].map(M),
          ytd: [1.12, 1.15, 1.19, 1.23, 1.27, 1.32, 1.37, 1.325, 1.22].map(M),
          axis: { daily: [M(1.2), M(1.5)], ytd: [M(1.1), M(1.5)] },
        }),
      },
      NWS: {
        Total: metric({
          unit: "rupiah",
          target: M(1.45),
          mtd: [1.35, 1.36, 1.37, 1.37, 1.4, 1.31, 1.26, 1.21].map(M),
          ytd: [1.15, 1.18, 1.21, 1.25, 1.29, 1.33, 1.37, 1.34, 1.21].map(M),
          axis: { daily: [M(1.19), M(1.47)], ytd: [M(1.14), M(1.52)] },
        }),
        Tabungan: tabungan,
        Giro: metric({
          unit: "rupiah",
          target: JT(280),
          mtd: [300, 300, 300, 310, 320, 300, 290, 260].map(JT),
          ytd: [260, 270, 280, 290, 300, 310, 320, 300, 260].map(JT),
          axis: { daily: [JT(260), JT(340)], ytd: [JT(260), JT(340)] },
        }),
        Deposito: metric({
          unit: "rupiah",
          target: JT(170),
          mtd: [160, 160, 160, 160, 160, 150, 140, 140].map(JT),
          ytd: [150, 150, 150, 160, 160, 160, 160, 160, 140].map(JT),
          axis: { daily: [JT(136), JT(170)], ytd: [JT(136), JT(170)] },
          anomalies: false,
        }),
        CASA: metric({
          unit: "rupiah",
          target: M(1.28),
          mtd: [1.19, 1.2, 1.21, 1.21, 1.24, 1.16, 1.12, 1.07].map(M),
          ytd: [1.0, 1.03, 1.06, 1.09, 1.13, 1.17, 1.21, 1.18, 1.07].map(M),
          axis: { daily: [M(1.04), M(1.3)], ytd: [M(0.96), M(1.28)] },
        }),
      },
    },
    loan: {
      Total: metric({
        unit: "rupiah",
        target: M(1.2),
        mtd: [1.004, 1.009, 1.014, 1.019, 1.021, 1.024, 1.027, 1.03].map(M),
        ytd: [0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1.0, 1.002, 1.03].map(M),
        axis: { daily: [M(1.0), M(1.2)], ytd: [M(0.88), M(1.2)] },
        anomalies: false,
      }),
      Mikro: metric({
        unit: "rupiah",
        target: JT(900),
        mtd: [760, 764, 768, 772, 773, 775, 778, 780].map(JT),
        ytd: [666, 681, 696, 711, 726, 741, 756, 758, 780].map(JT),
        axis: { daily: [JT(700), JT(900)], ytd: [JT(600), JT(900)] },
        anomalies: false,
      }),
      Konsumer: metric({
        unit: "rupiah",
        target: JT(300),
        mtd: [244, 245, 246, 247, 248, 249, 249, 250].map(JT),
        ytd: [213, 218, 223, 228, 233, 238, 243, 244, 250].map(JT),
        axis: { daily: [JT(200), JT(300)], ytd: [JT(200), JT(300)] },
        anomalies: false,
      }),
    },
    risk: {
      KOL2: metric({
        unit: "percent",
        target: 5,
        mtd: [3.0, 3.0, 3.0, 3.1, 3.0, 3.1, 3.1, 3.1],
        ytd: [3.4, 3.3, 3.3, 3.2, 3.2, 3.1, 3.1, 3.0, 3.1],
        axis: { daily: [3, 5], ytd: [3, 5] },
        anomalies: false,
      }),
      NPL: metric({
        unit: "percent",
        target: 3,
        mtd: [2.1, 2.1, 2.1, 2.2, 2.1, 2.2, 2.2, 2.2],
        ytd: [2.5, 2.4, 2.4, 2.3, 2.3, 2.2, 2.2, 2.1, 2.2],
        axis: { daily: [1, 3], ytd: [1, 3] },
        anomalies: false,
      }),
    },
    ckpn: metric({
      unit: "rupiah",
      mtd: [42.6, 42.8, 43.0, 43.3, 43.5, 43.8, 44.0, 44.2].map(JT),
      ytd: [4.6, 9.5, 14.8, 19.9, 24.6, 29.8, 35.1, 42.4, 44.2].map(JT),
      axis: { daily: [JT(42), JT(46)], ytd: [JT(0), JT(48)] },
      anomalies: false,
    }),
  },
  ratios: [
    {
      id: "cof",
      name: "COF",
      description: "Cost of Fund · akumulasi sejak Januari",
      value: 1.0,
      change: -0.2,
      compareLabel: "vs periode sama tahun lalu",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
    },
    {
      id: "coc",
      name: "COC",
      description: "Cost of Credit · akumulasi sejak Januari",
      value: 4.3,
      change: 0.1,
      compareLabel: "vs periode sama tahun lalu",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
    },
    {
      id: "cir",
      name: "CIR",
      description: "Cost to Income Ratio · bulan berjalan",
      value: 90.0,
      change: -1.5,
      compareLabel: "vs Agustus",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
    },
    {
      id: "bopo",
      name: "BOPO",
      description: "Beban Operasional / Pendapatan Operasional · bulan berjalan",
      value: 73.8,
      change: -0.8,
      compareLabel: "vs Agustus",
      reference: "Ideal 70–90%",
      higherIsBetter: false,
    },
  ],
  ratiosAsOf: "2026-09-08",
  summary: {
    generatedAt: "2026-09-09",
    prioritas: "Mulai dari DPK: tahan dana Tabungan dan Giro ritel, penyumbang penurunan terbesar.",
    masihAman: "Kualitas pinjaman terjaga: KOL2 3,1% dan NPL 2,2% di bawah batas maksimum.",
    perluDiperhatikan: "CKPN naik 5,7 jt dan COC naik 0,1 poin dibanding periode yang sama tahun lalu.",
  },
};

export const UKO_DASHBOARDS = {
  [kediriKota.unit.code]: kediriKota,
};
