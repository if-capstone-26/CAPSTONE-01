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

const USER_UKO: Record<string, string> = {
  'ops.kediri.kota@example.com': 'UKO001',
  'ops.kediri.pare@example.com': 'UKO002',
  'ops.malang.kota@example.com': 'UKO003',
};

const USERS = [
  {
    email: 'regional.jatim@example.com',
    fullName: 'Rina Wijaya',
    role: UserRole.regional,
    area: null,
  },
  {
    email: 'area.kediri@example.com',
    fullName: 'Agus Pratama',
    role: UserRole.area,
    area: 'KDR',
  },
  {
    email: 'area.malang@example.com',
    fullName: 'Dewi Lestari',
    role: UserRole.area,
    area: 'MLG',
  },
  {
    email: 'ops.kediri.kota@example.com',
    fullName: 'Budi Santoso',
    role: UserRole.operational,
    area: 'KDR',
  },
  {
    email: 'ops.kediri.pare@example.com',
    fullName: 'Sari Handayani',
    role: UserRole.operational,
    area: 'KDR',
  },
  {
    email: 'ops.malang.kota@example.com',
    fullName: 'Hendra Gunawan',
    role: UserRole.operational,
    area: 'MLG',
  },
];

const METRICS = [
  {
    code: 'DPK',
    name: 'Dana Pihak Ketiga',
    unit: 'rupiah',
    direction: MetricDirection.higher_is_better,
    defaultTarget: 25_000_000_000,
  },
  {
    code: 'CASA',
    name: 'Rasio CASA',
    unit: 'percent',
    direction: MetricDirection.higher_is_better,
    defaultTarget: 65,
  },
  {
    code: 'KREDIT',
    name: 'Outstanding Kredit',
    unit: 'rupiah',
    direction: MetricDirection.higher_is_better,
    defaultTarget: 40_000_000_000,
  },
  {
    code: 'NPL',
    name: 'Non Performing Loan',
    unit: 'percent',
    direction: MetricDirection.lower_is_better,
    defaultTarget: 2.5,
  },
];

const CLUSTERS = [
  {
    code: 'FUNDING_DECLINE',
    name: 'Penurunan Simpanan',
    description: 'Saldo simpanan turun di bawah tren atau target.',
    recommendations: [
      {
        title: 'Hubungi nasabah dengan penarikan besar',
        body: 'Kontak 20 nasabah dengan penarikan terbesar minggu ini untuk memahami alasan dan menawarkan produk retensi.',
        baseScore: 5,
      },
      {
        title: 'Program promo tabungan',
        body: 'Jalankan promo hadiah setoran untuk nasabah eksisting selama 2 minggu.',
        baseScore: 3,
      },
    ],
  },
  {
    code: 'CREDIT_QUALITY',
    name: 'Kualitas Kredit',
    description: 'NPL meningkat atau mendekati batas toleransi.',
    recommendations: [
      {
        title: 'Kunjungi debitur DPD 30+',
        body: 'Prioritaskan kunjungan ke debitur dengan tunggakan di atas 30 hari dan susun rencana restrukturisasi.',
        baseScore: 5,
      },
      {
        title: 'Review pipeline kredit baru',
        body: 'Perketat verifikasi usaha pada pengajuan kredit minggu ini.',
        baseScore: 2,
      },
    ],
  },
  {
    code: 'GROWTH_OPPORTUNITY',
    name: 'Peluang Pertumbuhan',
    description: 'KPI di atas target dengan ruang ekspansi.',
    recommendations: [
      {
        title: 'Cross-sell ke nasabah payroll',
        body: 'Tawarkan produk kredit konsumer ke nasabah payroll dengan saldo stabil.',
        baseScore: 4,
      },
    ],
  },
];

const PERIOD = { start: new Date('2026-09-01'), end: new Date('2026-09-30') };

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
  for (const { area, ...user } of USERS) {
    const uko = USER_UKO[user.email];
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

/** Upserts cluster templates and inserts their catalog recommendations if missing. */
async function seedClusters() {
  for (const { recommendations, ...template } of CLUSTERS) {
    const row = await prisma.clusterTemplate.upsert({
      where: { code: template.code },
      update: template,
      create: template,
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
  const operational = users.filter((u) => u.role === UserRole.operational);
  for (const [i, user] of operational.entries()) {
    for (const metric of metrics) {
      const target = Number(metric.defaultTarget);
      const ratio =
        metric.direction === MetricDirection.higher_is_better
          ? 0.9 + i * 0.08
          : 1.2 - i * 0.2;
      const data = {
        metricId: metric.id,
        userId: user.id,
        areaId: user.areaId!,
        regionId: user.regionId,
        periodStart: PERIOD.start,
        periodEnd: PERIOD.end,
        value: (target * ratio).toFixed(4),
        targetValue: target.toFixed(4),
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
  await seedClusters();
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
