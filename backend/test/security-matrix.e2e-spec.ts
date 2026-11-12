import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from './../src/prisma/prisma.service.js';
import {
  asUser,
  assertLocalDatabase,
  createApp,
  ensureSelection,
  seedUserIds,
  SeedUser,
} from './support/security.js';

type Role = 'uko' | 'area' | 'regional';
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** One seeded caller per role; `code` is a UKO inside that caller's jurisdiction. */
const ACTORS: Record<Role, { user: SeedUser; code: string }> = {
  uko: { user: 'maya', code: '1074' },
  area: { user: 'areaMedan1', code: '1005' },
  regional: { user: 'regional', code: '1005' },
};

describe.skipIf(!process.env.DATABASE_URL)(
  'Security: endpoint x role matrix and read-only (e2e, BAB 4.1, SC-01)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let ids: Record<SeedUser, string>;
    let runId: string;
    let itemId: string;
    const http = () => request(app.getHttpServer());
    const as = (role: Role) => asUser(ids[ACTORS[role].user]);

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      prisma = app.get(PrismaService);
      ids = await seedUserIds(prisma);
      runId = await ensureSelection(app, ids.maya);
      const run = await http()
        .get(`/api/recommendations/runs/${runId}`)
        .set(as('uko'))
        .expect(200);
      itemId = run.body.clusters[0].items[0].id;
    });

    afterAll(async () => {
      await app.close();
    });

    /** Rows every rejected write must leave untouched. */
    const rowCounts = async () => ({
      users: await prisma.user.count(),
      runs: await prisma.summaryRun.count(),
      clusters: await prisma.runCluster.count(),
      selections: await prisma.recommendationSelection.count(),
      scores: await prisma.recommendationScore.count(),
    });

    // S1: BAB 4.1. Each row is [method, path, status for UKO, Area, Regional].
    const MATRIX: [Method, (role: Role) => string, number, number, number][] = [
      ['get', () => '/api/me', 200, 200, 200],
      ['get', () => '/api/uko', 200, 200, 200],
      ['get', (role) => `/api/uko/${ACTORS[role].code}`, 200, 200, 200],
      ['get', () => '/api/recommendations/current', 200, 403, 403],
      ['get', () => `/api/recommendations/runs/${runId}`, 200, 403, 403],
      ['get', () => '/api/selections', 200, 200, 200],
      ['get', () => '/api/selections/stats', 200, 200, 200],
      // POST for UKO answers 201 Created, which BAB 4.1 writes as "ya".
      ['post', () => '/api/recommendations/runs', 201, 403, 403],
    ];

    describe.each(MATRIX)('S1 %s %s', (method, path, uko, area, regional) => {
      it.each([
        ['uko', uko],
        ['area', area],
        ['regional', regional],
      ] as [Role, number][])('%s gets %i', async (role, status) => {
        await http()[method](path(role)).set(as(role)).expect(status);
      });
    });

    it('S1 POST /api/recommendations/runs/:runId/selections is 403 (not 404 or 405) for Area and Regional', async () => {
      for (const role of ['area', 'regional'] as Role[]) {
        const res = await http()
          .post(`/api/recommendations/runs/${runId}/selections`)
          .set(as(role))
          .send({ itemIds: [itemId] });
        expect({ role, status: res.status }).toEqual({ role, status: 403 });
      }
    });

    it('S6 rejected writes by Area and Regional leave every table unchanged', async () => {
      const before = await rowCounts();
      for (const role of ['area', 'regional'] as Role[]) {
        await http()
          .post('/api/recommendations/runs')
          .set(as(role))
          .expect(403);
        await http()
          .post(`/api/recommendations/runs/${runId}/selections`)
          .set(as(role))
          .send({ itemIds: [itemId] })
          .expect(403);
      }
      expect(await rowCounts()).toEqual(before);
    });

    it('S6 write verbs on read endpoints are rejected without side effects', async () => {
      const before = await rowCounts();
      const paths = [
        '/api/me',
        '/api/uko',
        '/api/uko/1005',
        '/api/selections',
        '/api/selections/stats',
        '/api/areas/MEDAN-1',
      ];
      const seen: string[] = [];
      for (const path of paths) {
        for (const method of ['post', 'put', 'patch', 'delete'] as Method[]) {
          for (const role of ['area', 'regional'] as Role[]) {
            const res = await http()[method](path).set(as(role)).send({});
            // Nest has no route for these verbs, so the answer is 404 "Cannot <VERB>".
            if (res.status !== 404)
              seen.push(`${method} ${path} ${role} -> ${res.status}`);
          }
        }
      }
      expect(seen).toEqual([]);
      expect(await rowCounts()).toEqual(before);
    });

    it('S8 a second selection for the same run is 409; Area and Regional cannot save one', async () => {
      const { body: run } = await http()
        .post('/api/recommendations/runs')
        .set(as('uko'))
        .expect(201);
      const [first, second] = run.clusters[0].items;
      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as('uko'))
        .send({ itemIds: [first.id] })
        .expect(201);
      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as('uko'))
        .send({ itemIds: [second.id] })
        .expect(409);
      for (const role of ['area', 'regional'] as Role[]) {
        await http()
          .post(`/api/recommendations/runs/${run.id}/selections`)
          .set(as(role))
          .send({ itemIds: [second.id] })
          .expect(403);
      }
    });
  },
);
