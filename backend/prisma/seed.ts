import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ContentSource,
  MetricDirection,
  PrismaClient,
  UserRole,
} from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/password.js';
import { readOffices, resolveMlDataDir } from '../src/uko/data/ml-csv.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }),
});

/** Short hierarchy code from an ml/data name, e.g. Area Medan 1 becomes MEDAN-1. */
function hierarchyCode(name: string): string {
  return name
    .replace(/^Area /, '')
    .replace(/ \(.*\)$/, '')
    .toUpperCase()
    .replace(/\s+/g, '-');
}

const OFFICES = readOffices(resolveMlDataDir(process.env.ML_DATA_DIR));

const REGIONS = [...new Set(OFFICES.map((office) => office.region))].map(
  (name) => ({ code: hierarchyCode(name), name }),
);

const AREAS = [...new Set(OFFICES.map((office) => office.area))].map(
  (name) => ({
    code: hierarchyCode(name),
    name,
    region: hierarchyCode(OFFICES.find((o) => o.area === name)!.region),
  }),
);

const UKOS = OFFICES.map(({ code, name, area }) => ({
  code,
  name,
  area: hierarchyCode(area),
}));

const DEMO_REGION = 'REGION-1';

const DEFAULT_SEED_PASSWORD = 'Demo1234!';
const SEED_PASSWORD = process.env.SEED_PASSWORD || DEFAULT_SEED_PASSWORD;

const USERS = [
  {
    email: 'regional.sumut@example.com',
    fullName: 'Rina Wijaya',
    role: UserRole.regional,
    region: 'REGION-1',
    area: null,
    uko: null,
  },
  {
    email: 'regional.sumsel@example.com',
    fullName: 'Fajar Hidayat',
    role: UserRole.regional,
    region: 'REGION-2',
    area: null,
    uko: null,
  },
  {
    email: 'area.medan1@example.com',
    fullName: 'Agus Pratama',
    role: UserRole.area,
    area: 'MEDAN-1',
    uko: null,
  },
  {
    email: 'area.medan2@example.com',
    fullName: 'Dewi Lestari',
    role: UserRole.area,
    area: 'MEDAN-2',
    uko: null,
  },
  {
    email: 'ops.medan1.unit@example.com',
    fullName: 'Budi Santoso',
    role: UserRole.operational,
    area: 'MEDAN-1',
    uko: '1005',
  },
  {
    email: 'ops.medan1.kk@example.com',
    fullName: 'Sari Handayani',
    role: UserRole.operational,
    area: 'MEDAN-1',
    uko: '1007',
  },
  {
    email: 'ops.medan2.kcp@example.com',
    fullName: 'Hendra Gunawan',
    role: UserRole.operational,
    area: 'MEDAN-2',
    uko: '1027',
  },
  {
    email: 'ops.palembang1.kcp@example.com',
    fullName: 'Maya Sari',
    role: UserRole.operational,
    area: 'PALEMBANG-1',
    uko: '1074',
  },
  {
    email: 'ops.medan1.kc@example.com',
    fullName: 'Andi Nugroho',
    role: UserRole.operational,
    area: 'MEDAN-1',
    uko: '1001',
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
  '1001': {
    DPK: [3_100_000_000, 3_000_000_000],
    KREDIT: [1_800_000_000, 2_200_000_000],
    CIR: [68, 65],
    CKPN: [52_000_000, 50_000_000],
  },
  '1005': {
    DPK: [1_420_000_000, 1_800_000_000],
    KREDIT: [1_030_000_000, 1_200_000_000],
    CIR: [72, 65],
    CKPN: [48_000_000, 50_000_000],
  },
  '1007': {
    DPK: [2_100_000_000, 2_000_000_000],
    KREDIT: [900_000_000, 1_100_000_000],
    CIR: [60, 65],
    CKPN: [61_000_000, 55_000_000],
  },
  '1074': {
    DPK: [1_500_000_000, 1_800_000_000],
    KREDIT: [1_000_000_000, 1_200_000_000],
    CIR: [70, 65],
    CKPN: [55_000_000, 50_000_000],
  },
  '1027': {
    DPK: [1_700_000_000, 1_900_000_000],
    KREDIT: [1_500_000_000, 1_400_000_000],
    CIR: [64, 65],
    CKPN: [40_000_000, 45_000_000],
  },
};

/** Upserts the ml/data regions, areas and UKOs, and users for every role with the shared seed password. */
async function seedHierarchy() {
  const regionIds = new Map<string, bigint>();
  for (const region of REGIONS) {
    const row = await prisma.region.upsert({
      where: { code: region.code },
      update: { name: region.name },
      create: region,
    });
    regionIds.set(region.code, row.id);
  }

  const areaIds = new Map<string, bigint>();
  const areaRegions = new Map<string, bigint>();
  for (const { region, ...area } of AREAS) {
    const regionId = regionIds.get(region)!;
    const row = await prisma.area.upsert({
      where: { code: area.code },
      update: { name: area.name },
      create: { ...area, regionId },
    });
    areaIds.set(area.code, row.id);
    areaRegions.set(area.code, regionId);
  }

  const ukoIds = new Map<string, bigint>();
  for (const { area, ...uko } of UKOS) {
    const data = {
      ...uko,
      areaId: areaIds.get(area)!,
      regionId: areaRegions.get(area)!,
    };
    const row = await prisma.uko.upsert({
      where: { code: uko.code },
      update: data,
      create: data,
    });
    ukoIds.set(uko.code, row.id);
  }

  const passwordHash = await hashPassword(SEED_PASSWORD);
  const users = [];
  for (const { region, area, uko, ...user } of USERS) {
    const data = {
      ...user,
      passwordHash,
      regionId: area
        ? areaRegions.get(area)!
        : regionIds.get(region ?? DEMO_REGION)!,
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
    console.log(
      `  user ${user.id}: ${user.email} ${user.fullName} (${user.role})`,
    );
  }
  console.log(
    `Seeded ${users.length} users, ${UKOS.length} UKOs, ${metrics.length} metrics, ${CLUSTERS.length} cluster templates.`,
  );
  console.log(
    `Login password: ${process.env.SEED_PASSWORD ? '(from SEED_PASSWORD)' : DEFAULT_SEED_PASSWORD}`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
