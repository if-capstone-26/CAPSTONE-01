import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SEED_PASSWORD, SEED_USERS, SeedUser } from './seed-users.js';

export { SEED_PASSWORD, SEED_USERS };
export type { SeedUser };

/** Identity through the dev X-User-Id header (allowed unless AUTH_ALLOW_USER_HEADER=false). */
export const asUser = (id: string | bigint) => ({ 'X-User-Id': String(id) });

/** Identity through a bearer token from POST /api/auth/login. */
export const asBearer = (token: string) => ({
  Authorization: `Bearer ${token}`,
});

/** Logs a seeded account in with its real password and returns the bearer token. */
export async function loginToken(
  app: INestApplication,
  email: string,
  password = SEED_PASSWORD,
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ email, password })
    .expect(200);
  return res.body.token as string;
}

/** UKO codes per area and region, from ml/data/meta/uko_profile.csv (16 per area, 64 per region). */
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
export const MEDAN1_CODES = range(1001, 1016);
export const PALEMBANG1_CODES = range(1065, 1080);
export const REGION1_CODES = range(1001, 1064);
export const REGION2_CODES = range(1065, 1128);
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
    where: { email: { in: Object.values(SEED_USERS) } },
  });
  const byEmail = new Map(users.map((u) => [u.email, u.id.toString()]));
  const ids = Object.fromEntries(
    Object.entries(SEED_USERS).map(([key, email]) => [key, byEmail.get(email)]),
  );
  const missing = Object.keys(SEED_USERS).filter((key) => !ids[key]);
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

  /**
   * An operational user of UKO 1002 (MEDAN-1) who saved a selection while active and was then
   * deactivated, like an employee who left. Run RunCleanup before cleanup(): the run and selection
   * reference the user.
   */
  async createLeaver(app: INestApplication): Promise<string> {
    const uko = await this.prisma.uko.findUniqueOrThrow({
      where: { code: '1002' },
    });
    const tag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const user = await this.prisma.user.create({
      data: {
        email: `${TEMP_PREFIX}leaver-${tag}@example.com`,
        fullName: `${TEMP_PREFIX}leaver`,
        role: UserRole.operational,
        regionId: uko.regionId,
        areaId: uko.areaId,
        ukoId: uko.id,
        isActive: true,
      },
    });
    // A run is built from the caller's own metric_values, which the seed writes only for the
    // demo accounts; borrow Budi's figures (same area and region).
    const budi = await this.prisma.user.findUniqueOrThrow({
      where: { email: SEED_USERS.budi },
      include: { metricValues: true },
    });
    await this.prisma.metricValue.createMany({
      data: budi.metricValues.map(({ id: _id, recordedAt: _at, ...row }) => ({
        ...row,
        userId: user.id,
      })),
    });
    await ensureSelection(app, user.id.toString());
    await this.prisma.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });
    return user.id.toString();
  }

  /** Deletes every temporary user and returns the users row count that remains. */
  async cleanup(): Promise<number> {
    const temp = { email: { startsWith: TEMP_PREFIX } };
    // Normally RunCleanup already removed these; this covers leftovers of an interrupted run.
    await this.prisma.$transaction(async (tx) => {
      const runs = await tx.summaryRun.findMany({
        where: { user: temp },
        select: { id: true },
      });
      const runIds = runs.map((run) => run.id);
      await tx.recommendationSelection.deleteMany({ where: { user: temp } });
      await tx.recommendationScore.deleteMany({ where: { user: temp } });
      await tx.runCluster.deleteMany({
        where: { summaryRunId: { in: runIds } },
      });
      await tx.recommendation.deleteMany({
        where: { originRunId: { in: runIds } },
      });
      await tx.summaryRun.deleteMany({ where: { id: { in: runIds } } });
      await tx.metricValue.deleteMany({ where: { user: temp } });
      await tx.auditLog.deleteMany({ where: { actor: temp } });
      await tx.user.deleteMany({ where: temp });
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

/**
 * Puts back what a suite's runs and selections changed: deletes every run created after `begin()`
 * (with its selections, clusters and generated recommendations) and restores recommendation_scores,
 * which the selection trigger bumps and nothing ever lowers.
 */
export class RunCleanup {
  private lastRunId = 0n;
  private scores: {
    id: bigint;
    score: string;
    selectionCount: number;
    lastSelectedAt: Date | null;
    updatedAt: Date;
  }[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async begin(): Promise<void> {
    const last = await this.prisma.summaryRun.aggregate({ _max: { id: true } });
    this.lastRunId = last._max.id ?? 0n;
    this.scores = (
      await this.prisma.recommendationScore.findMany({
        select: {
          id: true,
          score: true,
          selectionCount: true,
          lastSelectedAt: true,
          updatedAt: true,
        },
      })
    ).map((row) => ({ ...row, score: row.score.toString() }));
  }

  /** Returns the number of runs deleted. */
  async cleanup(): Promise<number> {
    const runs = await this.prisma.summaryRun.findMany({
      where: { id: { gt: this.lastRunId } },
      select: { id: true },
    });
    const runIds = runs.map((run) => run.id);
    await this.prisma.$transaction(async (tx) => {
      await tx.recommendationSelection.deleteMany({
        where: { summaryRunId: { in: runIds } },
      });
      await tx.recommendationScore.deleteMany({
        where: { id: { notIn: this.scores.map((row) => row.id) } },
      });
      for (const { id, ...values } of this.scores) {
        await tx.recommendationScore.updateMany({
          where: {
            id,
            OR: [
              { score: { not: values.score } },
              { selectionCount: { not: values.selectionCount } },
            ],
          },
          data: values,
        });
      }
      await tx.runCluster.deleteMany({
        where: { summaryRunId: { in: runIds } },
      });
      await tx.recommendation.deleteMany({
        where: { originRunId: { in: runIds } },
      });
      await tx.summaryRun.deleteMany({ where: { id: { in: runIds } } });
    });
    return runIds.length;
  }
}
