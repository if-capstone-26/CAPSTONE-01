import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from './../src/prisma/prisma.service.js';
import {
  asBearer,
  asUser,
  assertLocalDatabase,
  createApp,
  ensureSelection,
  loginToken,
  RunCleanup,
  SEED_PASSWORD,
  SEED_USERS,
  seedUserIds,
  SeedUser,
} from './support/security.js';

type Role = 'uko' | 'area' | 'regional';
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Auth = 'header' | 'bearer';
const ROLES: Role[] = ['uko', 'area', 'regional'];

/** One seeded caller per role; `code` and `area` are inside that caller's jurisdiction. */
const ACTORS: Record<Role, { user: SeedUser; code: string; area: string }> = {
  uko: { user: 'maya', code: '1074', area: 'PALEMBANG-1' },
  area: { user: 'areaMedan1', code: '1005', area: 'MEDAN-1' },
  regional: { user: 'regional', code: '1005', area: 'MEDAN-1' },
};

describe.skipIf(!process.env.DATABASE_URL)(
  'Security: endpoint x role matrix and read-only (e2e, BAB 4.1, SC-01)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let ids: Record<SeedUser, string>;
    let runs: RunCleanup;
    let initialCounts: Awaited<ReturnType<typeof rowCounts>>;
    const tokens = {} as Record<Role, string>;
    let runId: string;
    let itemId: string;
    const http = () => request(app.getHttpServer());
    const as = (role: Role, auth: Auth = 'bearer') =>
      auth === 'bearer'
        ? asBearer(tokens[role])
        : asUser(ids[ACTORS[role].user]);

    /** Rows every rejected write must leave untouched, and that the suite must leave as found. */
    const rowCounts = async () => ({
      users: await prisma.user.count(),
      sessions: await prisma.session.count(),
      runs: await prisma.summaryRun.count(),
      clusters: await prisma.runCluster.count(),
      selections: await prisma.recommendationSelection.count(),
      scores: await prisma.recommendationScore.count(),
    });

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      prisma = app.get(PrismaService);
      ids = await seedUserIds(prisma);
      runs = new RunCleanup(prisma);
      await runs.begin();
      initialCounts = await rowCounts();
      for (const role of ROLES) {
        tokens[role] = await loginToken(app, SEED_USERS[ACTORS[role].user]);
      }
      runId = await ensureSelection(app, ids.maya);
      const run = await http()
        .get(`/api/recommendations/runs/${runId}`)
        .set(as('uko'))
        .expect(200);
      itemId = run.body.clusters[0].items[0].id;
    });

    afterAll(async () => {
      for (const role of ROLES) {
        await http().post('/api/auth/logout').set(as(role)).expect(204);
      }
      await runs.cleanup();
      const finalCounts = await rowCounts();
      await app.close();
      // Runs, selections, scores and sessions made by this suite are gone again.
      expect(finalCounts).toEqual(initialCounts);
    });

    // S1: BAB 4.1. Each row is [method, path, status for UKO, Area, Regional].
    const MATRIX: [Method, (role: Role) => string, number, number, number][] = [
      ['get', () => '/api/me', 200, 200, 200],
      ['get', () => '/api/uko', 200, 200, 200],
      ['get', (role) => `/api/uko/${ACTORS[role].code}`, 200, 200, 200],
      ['get', () => '/api/areas', 403, 200, 200],
      ['get', (role) => `/api/areas/${ACTORS[role].area}`, 403, 200, 200],
      ['get', () => '/api/recommendations/current', 200, 403, 403],
      ['get', () => `/api/recommendations/runs/${runId}`, 200, 403, 403],
      ['get', () => '/api/selections', 200, 200, 200],
      ['get', () => '/api/selections/stats', 200, 200, 200],
      // POST for UKO answers 201 Created, which BAB 4.1 writes as "ya".
      ['post', () => '/api/recommendations/runs', 201, 403, 403],
    ];

    describe.each(['bearer', 'header'] as Auth[])('S1 via %s', (auth) => {
      describe.each(MATRIX)('%s %s', (method, path, uko, area, regional) => {
        it.each([
          ['uko', uko],
          ['area', area],
          ['regional', regional],
        ] as [Role, number][])('%s gets %i', async (role, status) => {
          await http()[method](path(role)).set(as(role, auth)).expect(status);
        });
      });

      it('POST /api/recommendations/runs/:runId/selections is 403 (not 404 or 405) for Area and Regional', async () => {
        for (const role of ['area', 'regional'] as Role[]) {
          const res = await http()
            .post(`/api/recommendations/runs/${runId}/selections`)
            .set(as(role, auth))
            .send({ itemIds: [itemId] });
          expect({ role, status: res.status }).toEqual({ role, status: 403 });
        }
      });
    });

    describe.each(ROLES)('S1 login and logout as %s', (role) => {
      const email = () => SEED_USERS[ACTORS[role].user];

      it('POST /api/auth/login with the seed password is 200 and the token names the same user', async () => {
        const { body } = await http()
          .post('/api/auth/login')
          .send({ email: email(), password: SEED_PASSWORD })
          .expect(200);
        const me = await http()
          .get('/api/me')
          .set(asBearer(body.token))
          .expect(200);
        expect(me.body.id).toBe(ids[ACTORS[role].user]);
        await http()
          .post('/api/auth/logout')
          .set(asBearer(body.token))
          .expect(204);
      });

      it('POST /api/auth/login with a wrong password is 401 and issues no session', async () => {
        const before = await prisma.session.count();
        const res = await http()
          .post('/api/auth/login')
          .send({ email: email(), password: `${SEED_PASSWORD}-wrong` })
          .expect(401);
        expect(res.body.token).toBeUndefined();
        expect(await prisma.session.count()).toBe(before);
      });

      it('POST /api/auth/logout is 204 and the revoked token is 401 afterwards', async () => {
        const token = await loginToken(app, email());
        await http().post('/api/auth/logout').set(asBearer(token)).expect(204);
        await http().get('/api/me').set(asBearer(token)).expect(401);
      });
    });

    it('S1 POST /api/auth/logout without a token is 204 and revokes nothing', async () => {
      const before = await prisma.session.count();
      await http().post('/api/auth/logout').expect(204);
      expect(await prisma.session.count()).toBe(before);
      await http().get('/api/me').set(as('area')).expect(200);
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
        '/api/areas',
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
