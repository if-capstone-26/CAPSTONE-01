import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from './../src/prisma/prisma.service.js';
import {
  asUser,
  assertLocalDatabase,
  createApp,
  seedUserIds,
  SeedUser,
} from './support/security.js';

// S7 / SC-03 (#97): every drill-down (GET /api/uko/:code) and summary-report download must leave an
// audit record (actor, target, time). Area aggregates read every UKO of the area but are not a
// drill-down, so they write none.
describe.skipIf(!process.env.DATABASE_URL)(
  'Security: audit trail (e2e, S7, SC-03)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let ids: Record<SeedUser, string>;
    let startId: bigint;
    const http = () => request(app.getHttpServer());

    /** Returns the audit rows written since the suite started, oldest first. */
    const written = () =>
      prisma.auditLog.findMany({
        where: { id: { gt: startId } },
        orderBy: { id: 'asc' },
      });

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      prisma = app.get(PrismaService);
      ids = await seedUserIds(prisma);
      const last = await prisma.auditLog.findFirst({ orderBy: { id: 'desc' } });
      startId = last?.id ?? 0n;
    });

    beforeEach(async () => {
      await prisma.auditLog.deleteMany({ where: { id: { gt: startId } } });
    });

    afterAll(async () => {
      await prisma.auditLog.deleteMany({ where: { id: { gt: startId } } });
      await app.close();
    });

    it('SC-03: GET /api/uko/:code by an Area Head writes an audit record (actor, target, time)', async () => {
      const before = new Date();
      await http().get('/api/uko/1005').set(asUser(ids.areaMedan1)).expect(200);
      const after = new Date();

      const rows = await written();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: BigInt(ids.areaMedan1),
        action: 'uko.view',
        targetType: 'uko',
        targetCode: '1005',
      });
      expect(rows[0].createdAt.getTime()).toBeGreaterThanOrEqual(
        before.getTime() - 1000,
      );
      expect(rows[0].createdAt.getTime()).toBeLessThanOrEqual(
        after.getTime() + 1000,
      );
    });

    it('records the canonical UKO code and one row per drill-down', async () => {
      await http().get('/api/uko/1005').set(asUser(ids.budi)).expect(200);
      await http()
        .get('/api/uko/1005?period=2026-09')
        .set(asUser(ids.budi))
        .expect(200);

      const rows = await written();
      expect(rows.map((r) => [r.actorId, r.targetCode])).toEqual([
        [BigInt(ids.budi), '1005'],
        [BigInt(ids.budi), '1005'],
      ]);
    });

    it.each([
      ['1074', 403, 'outside the jurisdiction'],
      ['9999', 404, 'unknown UKO'],
      ['1074%00', 404, 'invalid code'],
    ])(
      'a refused drill-down (%s, %i, %s) writes no record',
      async (code, status) => {
        await http()
          .get(`/api/uko/${code}`)
          .set(asUser(ids.areaMedan1))
          .expect(status);
        expect(await written()).toHaveLength(0);
      },
    );

    it('an unauthenticated drill-down writes no record', async () => {
      await http().get('/api/uko/1005').expect(401);
      expect(await written()).toHaveLength(0);
    });

    it('area aggregates and UKO lists are not drill-downs and write no record', async () => {
      await http()
        .get('/api/areas/MEDAN-1')
        .set(asUser(ids.areaMedan1))
        .expect(200);
      await http().get('/api/uko').set(asUser(ids.areaMedan1)).expect(200);
      expect(await written()).toHaveLength(0);
    });

    // No summary-report download endpoint exists yet. When one is added it must call
    // AuditService.record(user, AuditAction.reportDownload, target) like the drill-down does.
    it.todo(
      'SC-03: downloading the summary report writes an audit record (no download endpoint yet)',
    );
  },
);
