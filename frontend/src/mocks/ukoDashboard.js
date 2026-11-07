const M = (value) => Math.round(value * 1_000_000_000);
const JT = (value) => Math.round(value * 1_000_000);

function series({ unit, target = null, mtd, ytd, axis }) {
  return {
    unit,
    target,
    values: { "7d": mtd.slice(1), mtd, ytd },
    axis: { "7d": axis.daily, mtd: axis.daily, ytd: axis.ytd },
  };
}

export const UKO_PLACEHOLDER = {
  referenceDpk: M(1.42),
  kpis: {
    totalOs: {
      value: M(1.03),
      target: M(1.2),
      change: { "7d": 2.1, mtd: 2.8, ytd: 12 },
      risks: [
        { id: "KOL2", metric: "kol2", max: 5 },
        { id: "NPL", metric: "npl", max: 3 },
      ],
    },
    ckpn: {
      value: JT(44.2),
      change: JT(5.7),
      compareLabel: "vs periode sama tahun lalu",
    },
  },
  charts: {
    loan: {
      Total: series({
        unit: "rupiah",
        target: M(1.2),
        mtd: [1.004, 1.009, 1.014, 1.019, 1.021, 1.024, 1.027, 1.03].map(M),
        ytd: [0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1.0, 1.002, 1.03].map(M),
        axis: { daily: [M(1.0), M(1.2)], ytd: [M(0.88), M(1.2)] },
      }),
      Mikro: series({
        unit: "rupiah",
        target: JT(900),
        mtd: [760, 764, 768, 772, 773, 775, 778, 780].map(JT),
        ytd: [666, 681, 696, 711, 726, 741, 756, 758, 780].map(JT),
        axis: { daily: [JT(700), JT(900)], ytd: [JT(600), JT(900)] },
      }),
      Konsumer: series({
        unit: "rupiah",
        target: JT(300),
        mtd: [244, 245, 246, 247, 248, 249, 249, 250].map(JT),
        ytd: [213, 218, 223, 228, 233, 238, 243, 244, 250].map(JT),
        axis: { daily: [JT(200), JT(300)], ytd: [JT(200), JT(300)] },
      }),
    },
    ckpn: series({
      unit: "rupiah",
      mtd: [42.6, 42.8, 43.0, 43.3, 43.5, 43.8, 44.0, 44.2].map(JT),
      ytd: [4.6, 9.5, 14.8, 19.9, 24.6, 29.8, 35.1, 42.4, 44.2].map(JT),
      axis: { daily: [JT(42), JT(46)], ytd: [JT(0), JT(48)] },
    }),
  },
  ratios: [
    {
      id: "cof",
      name: "COF",
      description: "Cost of Fund · akumulasi sejak Januari",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
    },
    {
      id: "coc",
      name: "COC",
      description: "Cost of Credit · akumulasi sejak Januari",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
      needsLoans: true,
    },
    {
      id: "cir",
      name: "CIR",
      description: "Cost to Income Ratio · bulan berjalan",
      reference: "Semakin kecil semakin baik",
      higherIsBetter: false,
    },
    {
      id: "bopo",
      name: "BOPO",
      description: "Beban Operasional / Pendapatan Operasional · bulan berjalan",
      reference: "Ideal 70–90%",
      higherIsBetter: false,
    },
  ],
};
