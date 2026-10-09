import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ContentSource,
  MetricDirection,
  PrismaClient,
  UserRole,
} from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }),
});

const REGION = { code: 'JTM', name: 'Regional Jatim' };

const AREAS = [
  { code: 'KDR', name: 'Area Kediri' },
  { code: 'MLG', name: 'Area Malang' },
];

const UKOS = [
  { code: 'UKO001', name: 'BRI Unit Kediri Kota', area: 'KDR' },
  { code: 'UKO002', name: 'BRI Unit Pare', area: 'KDR' },
  { code: 'UKO003', name: 'BRI Unit Malang Kota', area: 'MLG' },
];

const USERS = [
  {
    email: 'regional.jatim@example.com',
    fullName: 'Rina Wijaya',
    role: UserRole.regional,
    area: null,
    uko: null,
  },
  {
    email: 'area.kediri@example.com',
    fullName: 'Agus Pratama',
    role: UserRole.area,
    area: 'KDR',
    uko: null,
  },
  {
    email: 'area.malang@example.com',
    fullName: 'Dewi Lestari',
    role: UserRole.area,
    area: 'MLG',
    uko: null,
  },
  {
    email: 'ops.kediri.kota@example.com',
    fullName: 'Budi Santoso',
    role: UserRole.operational,
    area: 'KDR',
    uko: 'UKO001',
  },
  {
    email: 'ops.kediri.pare@example.com',
    fullName: 'Sari Handayani',
    role: UserRole.operational,
    area: 'KDR',
    uko: 'UKO002',
  },
  {
    email: 'ops.malang.kota@example.com',
    fullName: 'Hendra Gunawan',
    role: UserRole.operational,
    area: 'MLG',
    uko: 'UKO003',
  },
];

const METRICS = [
  {
    code: 'DPK',
    name: 'DPK',
    unit: 'rupiah',
    direction: MetricDirection.higher_is_better,
    defaultTarget: 1_800_000_000,
  },
  {
    code: 'KREDIT',
    name: 'Capaian target kredit',
    unit: 'rupiah',
    direction: MetricDirection.higher_is_better,
    defaultTarget: 1_200_000_000,
  },
  {
    code: 'CIR',
    name: 'CIR',
    unit: 'percent',
    direction: MetricDirection.lower_is_better,
    defaultTarget: 65,
  },
  {
    code: 'CKPN',
    name: 'CKPN',
    unit: 'rupiah',
    direction: MetricDirection.lower_is_better,
    defaultTarget: 50_000_000,
  },
];

const CLUSTERS = [
  {
    code: 'FUNDING_DECLINE',
    name: 'Penurunan simpanan',
    description: 'DPK berada di bawah target.',
    metrics: ['DPK'],
    recommendations: [
      {
        title: 'Hubungi 5 nasabah dengan penarikan terbesar minggu ini',
        body: 'Pahami alasan penarikan dan tawarkan produk retensi sebelum dana berpindah.',
        baseScore: 5,
      },
      {
        title: 'Tawarkan deposito ke nasabah prioritas untuk menahan dana',
        body: 'Gunakan rate spesial untuk nasabah prioritas dengan saldo menurun.',
        baseScore: 4,
      },
      {
        title: 'Adakan program hadiah tabungan untuk nasabah baru bulan ini',
        body: 'Program hadiah langsung untuk pembukaan rekening dengan setoran minimum.',
        baseScore: 3,
      },
      {
        title: 'Kunjungi pasar dan sentra usaha untuk akuisisi rekening baru',
        body: 'Jadwalkan kunjungan mantri ke pasar dan sentra UMKM di wilayah kerja.',
        baseScore: 2,
      },
    ],
  },
  {
    code: 'CREDIT_GROWTH',
    name: 'Pertumbuhan kredit',
    description: 'Realisasi kredit berada di bawah target.',
    metrics: ['KREDIT'],
    recommendations: [
      {
        title: 'Percepat proses pengajuan KUR Mikro yang tertunda',
        body: 'Tinjau berkas yang tertahan lebih dari 3 hari dan lengkapi dokumen yang kurang.',
        baseScore: 4,
      },
      {
        title: 'Tawarkan kredit konsumer ke nasabah payroll',
        body: 'Prioritaskan nasabah payroll dengan saldo stabil dan tanpa tunggakan.',
        baseScore: 3,
      },
      {
        title: 'Jadwalkan kunjungan ke calon debitur dari daftar referral',
        body: 'Gunakan referral nasabah eksisting untuk menjangkau calon debitur baru.',
        baseScore: 2,
      },
    ],
  },
  {
    code: 'COST_EFFICIENCY',
    name: 'Efisiensi biaya',
    description: 'CIR melewati batas maksimum.',
    metrics: ['CIR'],
    recommendations: [
      {
        title: 'Tinjau jadwal lembur pada jam dengan transaksi rendah',
        body: 'Sesuaikan jadwal lembur dengan pola transaksi harian unit.',
        baseScore: 5,
      },
      {
        title:
          'Evaluasi biaya operasional non-esensial seperti ATK dan listrik',
        body: 'Identifikasi pos biaya yang dapat ditekan tanpa mengganggu layanan.',
        baseScore: 4,
      },
      {
        title: 'Alihkan transaksi rutin nasabah ke BRImo dan agen BRILink',
        body: 'Kurangi beban teller dengan mengarahkan transaksi sederhana ke kanal digital.',
        baseScore: 2,
      },
    ],
  },
  {
    code: 'CREDIT_QUALITY',
    name: 'Kualitas kredit',
    description: 'CKPN melewati batas maksimum.',
    metrics: ['CKPN'],
    recommendations: [
      {
        title: 'Kunjungi debitur dengan tunggakan di atas 30 hari',
        body: 'Prioritaskan debitur dengan tunggakan terbesar dan catat komitmen pembayaran.',
        baseScore: 5,
      },
      {
        title: 'Susun rencana restrukturisasi untuk debitur berpotensi macet',
        body: 'Ajukan restrukturisasi sebelum debitur masuk kolektibilitas 3.',
        baseScore: 3,
      },
    ],
  },
  {
    code: 'GROWTH_OPPORTUNITY',
    name: 'Peluang pertumbuhan',
    description: 'Langkah umum untuk menjaga dan menumbuhkan kinerja unit.',
    metrics: [],
    recommendations: [
      {
        title: 'Perluas jaringan agen BRILink di wilayah kerja',
        body: 'Rekrut agen baru di desa yang belum terjangkau layanan.',
        baseScore: 3,
      },
      {
        title: 'Lakukan sosialisasi produk di komunitas UMKM setempat',
        body: 'Gandeng paguyuban UMKM untuk sosialisasi produk simpanan dan kredit.',
        baseScore: 2,
      },
    ],
  },
];

const PERIOD = { start: new Date('2026-09-01'), end: new Date('2026-09-08') };

const METRIC_VALUES: Record<string, Record<string, [number, number]>> = {
  UKO001: {
    DPK: [1_420_000_000, 1_800_000_000],
    KREDIT: [1_030_000_000, 1_200_000_000],
    CIR: [72, 65],
    CKPN: [48_000_000, 50_000_000],
  },
  UKO002: {
    DPK: [2_100_000_000, 2_000_000_000],
    KREDIT: [900_000_000, 1_100_000_000],
    CIR: [60, 65],
    CKPN: [61_000_000, 55_000_000],
  },
  UKO003: {
    DPK: [1_700_000_000, 1_900_000_000],
    KREDIT: [1_500_000_000, 1_400_000_000],
    CIR: [64, 65],
    CKPN: [40_000_000, 45_000_000],
  },
};

/** Upserts the region, its areas and UKOs, and users for every role. */
async function seedHierarchy() {
  const region = await prisma.region.upsert({
    where: { code: REGION.code },
    update: { name: REGION.name },
    create: REGION,
  });

  const areaIds = new Map<string, bigint>();
  for (const area of AREAS) {
    const row = await prisma.area.upsert({
      where: { code: area.code },
      update: { name: area.name },
      create: { ...area, regionId: region.id },
    });
    areaIds.set(area.code, row.id);
  }

  const ukoIds = new Map<string, bigint>();
  for (const { area, ...uko } of UKOS) {
    const data = { ...uko, areaId: areaIds.get(area)!, regionId: region.id };
    const row = await prisma.uko.upsert({
      where: { code: uko.code },
      update: data,
      create: data,
    });
    ukoIds.set(uko.code, row.id);
  }

  const users = [];
  for (const { area, uko, ...user } of USERS) {
    const data = {
      ...user,
      regionId: region.id,
      areaId: area ? areaIds.get(area)! : null,
      ukoId: uko ? ukoIds.get(uko)! : null,
    };
    users.push(
      await prisma.user.upsert({
        where: { email: user.email },
        update: data,
        create: data,
        include: { uko: true },
      }),
    );
  }
  return users;
}

/** Upserts the metric catalog. */
async function seedMetrics() {
  return Promise.all(
    METRICS.map((metric) =>
      prisma.metric.upsert({
        where: { code: metric.code },
        update: metric,
        create: metric,
      }),
    ),
  );
}

/** Upserts cluster templates, links them to metrics, and inserts missing catalog recommendations. */
async function seedClusters(metrics: Awaited<ReturnType<typeof seedMetrics>>) {
  const metricIds = new Map(metrics.map((m) => [m.code, m.id]));
  for (const { recommendations, metrics: codes, ...template } of CLUSTERS) {
    const row = await prisma.clusterTemplate.upsert({
      where: { code: template.code },
      update: template,
      create: template,
    });
    await prisma.clusterTemplateMetric.createMany({
      data: codes.map((code) => ({
        clusterTemplateId: row.id,
        metricId: metricIds.get(code)!,
      })),
      skipDuplicates: true,
    });
    for (const rec of recommendations) {
      const existing = await prisma.recommendation.findFirst({
        where: {
          clusterTemplateId: row.id,
          title: rec.title,
          source: ContentSource.catalog,
        },
      });
      if (existing) continue;
      await prisma.recommendation.create({
        data: {
          ...rec,
          clusterTemplateId: row.id,
          source: ContentSource.catalog,
        },
      });
    }
  }
}

/** Upserts one period of metric values for each operational user. */
async function seedMetricValues(
  users: Awaited<ReturnType<typeof seedHierarchy>>,
  metrics: Awaited<ReturnType<typeof seedMetrics>>,
) {
  for (const user of users) {
    const values = user.uko && METRIC_VALUES[user.uko.code];
    if (!values) continue;
    for (const metric of metrics) {
      const [value, target] = values[metric.code];
      const data = {
        metricId: metric.id,
        userId: user.id,
        areaId: user.areaId!,
        regionId: user.regionId,
        periodStart: PERIOD.start,
        periodEnd: PERIOD.end,
        value,
        targetValue: target,
      };
      await prisma.metricValue.upsert({
        where: {
          metricId_userId_periodStart: {
            metricId: metric.id,
            userId: user.id,
            periodStart: PERIOD.start,
          },
        },
        update: data,
        create: data,
      });
    }
  }
}

/** Runs all seed steps in dependency order. */
async function main() {
  const users = await seedHierarchy();
  const metrics = await seedMetrics();
  await seedClusters(metrics);
  await seedMetricValues(users, metrics);
  for (const user of users) {
    console.log(`  user ${user.id}: ${user.fullName} (${user.role})`);
  }
  console.log(
    `Seeded ${users.length} users, ${UKOS.length} UKOs, ${metrics.length} metrics, ${CLUSTERS.length} cluster templates.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
