import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/** The one place that injects the caller's identity; swap it when real authentication lands (S10). */
export const asUser = (id: string | bigint) => ({ 'X-User-Id': String(id) });

/** Seeded users (prisma/seed.ts). */
export const SEED = {
  regional: 'regional.sumut@example.com', // REGION-1
  areaMedan1: 'area.medan1@example.com',
  areaMedan2: 'area.medan2@example.com',
  budi: 'ops.medan1.utama@example.com', // UKO 1005, MEDAN-1
  sari: 'ops.medan1.kas@example.com', // UKO 1007, MEDAN-1
  hendra: 'ops.medan2.utama@example.com', // UKO 1027, MEDAN-2
  maya: 'ops.palembang1.sub@example.com', // UKO 1074, PALEMBANG-1, REGION-2
} as const;
export type SeedUser = keyof typeof SEED;

/** UKO codes per area and region, from ml/data/meta/uko_profile.csv (16 per area, 64 per region). */
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
export const MEDAN1_CODES = range(1001, 1016);
export const PALEMBANG1_CODES = range(1065, 1080);
export const REGION1_NAME = 'Region 1 (Sumatera Utara)';
export const REGION2_NAME = 'Region 2 (Sumatera Selatan)';
export const UKOS_PER_REGION = 64;

export const TEMP_PREFIX = 'e2e-tmp-';
const LOCAL_DB_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  'db',
  'postgres',
]);

/** Refuses to run unless DATABASE_URL points at a local or Docker Compose database, or the run is CI. */
export function assertLocalDatabase(url = process.env.DATABASE_URL): void {
  const host = url ? new URL(url).hostname : '';
  if (process.env.CI === 'true' || LOCAL_DB_HOSTS.has(host)) return;
  throw new Error(
    `Security e2e tests write temporary users; refusing DATABASE_URL host "${host}"`,
  );
}

/** Boots the app the way main.ts does (global /api prefix). */
export async function createApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  await app.init();
  return app;
}

export async function seedUserIds(
  prisma: PrismaService,
): Promise<Record<SeedUser, string>> {
  const users = await prisma.user.findMany({
    where: { email: { in: Object.values(SEED) } },
  });
  const byEmail = new Map(users.map((u) => [u.email, u.id.toString()]));
  const ids = Object.fromEntries(
    Object.entries(SEED).map(([key, email]) => [key, byEmail.get(email)]),
  );
  const missing = Object.keys(SEED).filter((key) => !ids[key]);
  if (missing.length) {
    throw new Error(
      `Seed users missing: ${missing.join(', ')}; run prisma db seed`,
    );
  }
  return ids as Record<SeedUser, string>;
}

export interface TempUsers {
  inactiveArea: string; // area MEDAN-1, inactive
  inactiveRegional: string; // REGION-1, inactive
  regional2: string; // REGION-2, active
  areaPalembang1: string; // area PALEMBANG-1, active
}

/**
 * Temporary users for one suite, created with Prisma (never through the seed). They carry the
 * e2e-tmp- email prefix and no dependent rows, so cleanup is a plain delete by that prefix.
 */
export class TempUserPool {
  private baseline = 0;

  constructor(private readonly prisma: PrismaService) {}

  async create(): Promise<TempUsers> {
    await this.cleanup(); // leftovers of an interrupted run
    this.baseline = await this.prisma.user.count();
    const [region1, region2] = await Promise.all(
      ['REGION-1', 'REGION-2'].map((code) =>
        this.prisma.region.findUniqueOrThrow({ where: { code } }),
      ),
    );
    const [medan1, palembang1] = await Promise.all(
      ['MEDAN-1', 'PALEMBANG-1'].map((code) =>
        this.prisma.area.findUniqueOrThrow({ where: { code } }),
      ),
    );
    const tag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const make = async (
      label: string,
      role: UserRole,
      regionId: bigint,
      areaId: bigint | null,
      isActive: boolean,
    ) => {
      const user = await this.prisma.user.create({
        data: {
          email: `${TEMP_PREFIX}${label}-${tag}@example.com`,
          fullName: `${TEMP_PREFIX}${label}`,
          role,
          regionId,
          areaId,
          isActive,
        },
      });
      return user.id.toString();
    };
    return {
      inactiveArea: await make(
        'inactive-area',
        UserRole.area,
        region1.id,
        medan1.id,
        false,
      ),
      inactiveRegional: await make(
        'inactive-regional',
        UserRole.regional,
        region1.id,
        null,
        false,
      ),
      regional2: await make(
        'regional-2',
        UserRole.regional,
        region2.id,
        null,
        true,
      ),
      areaPalembang1: await make(
        'area-palembang1',
        UserRole.area,
        region2.id,
        palembang1.id,
        true,
      ),
    };
  }

  /** Deletes every temporary user and returns the users row count that remains. */
  async cleanup(): Promise<number> {
    await this.prisma.user.deleteMany({
      where: { email: { startsWith: TEMP_PREFIX } },
    });
    return this.prisma.user.count();
  }

  /** The users row count before the temporary users were created. */
  get usersBefore(): number {
    return this.baseline;
  }
}

/** Gives a UKO user a run with one saved selection, creating them only when missing (idempotent). */
export async function ensureSelection(
  app: INestApplication,
  userId: string,
): Promise<string> {
  const http = () => request(app.getHttpServer());
  let run = (
    await http().get('/api/recommendations/current').set(asUser(userId))
  ).body;
  if (!run?.id) {
    run = (
      await http()
        .post('/api/recommendations/runs')
        .set(asUser(userId))
        .expect(201)
    ).body;
  }
  if (!run.selectedItemIds.length) {
    const item = run.clusters[0].items[0];
    await http()
      .post(`/api/recommendations/runs/${run.id}/selections`)
      .set(asUser(userId))
      .send({ itemIds: [item.id], note: 'e2e security' })
      .expect(201);
  }
  return run.id;
}
