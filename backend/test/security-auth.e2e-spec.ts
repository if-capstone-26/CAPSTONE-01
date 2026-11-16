import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from './../src/prisma/prisma.service.js';
import {
  asBearer,
  asUser,
  assertLocalDatabase,
  createApp,
  loginToken,
  SEED_USERS,
  seedUserIds,
  SeedUser,
} from './support/security.js';

/** Read endpoints that serve data, each in the jurisdiction of Area Medan 1. */
const READS = [
  '/api/me',
  '/api/uko',
  '/api/uko/1005',
  '/api/areas',
  '/api/areas/MEDAN-1',
  '/api/selections',
  '/api/selections/stats',
];

describe.skipIf(!process.env.DATABASE_URL)(
  'Security: bearer sessions and the dev header switch (e2e, S10)',
  () => {
    let app: INestApplication;
    let ids: Record<SeedUser, string>;
    let areaToken: string;
    let budiToken: string;
    const original = process.env.AUTH_ALLOW_USER_HEADER;
    const http = () => request(app.getHttpServer());
    // The guard reads the switch through ConfigService on every request, so a suite can flip it.
    const allowHeader = (allowed: boolean) => {
      process.env.AUTH_ALLOW_USER_HEADER = allowed ? 'true' : 'false';
    };

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      ids = await seedUserIds(app.get(PrismaService));
      areaToken = await loginToken(app, SEED_USERS.areaMedan1);
      budiToken = await loginToken(app, SEED_USERS.budi);
    });

    afterAll(async () => {
      if (original === undefined) delete process.env.AUTH_ALLOW_USER_HEADER;
      else process.env.AUTH_ALLOW_USER_HEADER = original;
      for (const token of [areaToken, budiToken]) {
        await http().post('/api/auth/logout').set(asBearer(token));
      }
      await app.close();
    });

    describe('AUTH_ALLOW_USER_HEADER=false (staging)', () => {
      beforeAll(() => allowHeader(false));

      it.each(READS)(
        'X-User-Id of a valid user is 401 on GET %s and serves nothing',
        async (path) => {
          const res = await http().get(path).set(asUser(ids.areaMedan1));
          expect(res.status).toBe(401);
          expect(res.body).toEqual({
            message: 'Missing bearer token',
            error: 'Unauthorized',
            statusCode: 401,
          });
        },
      );

      it('X-User-Id cannot create a run either', async () => {
        await http()
          .post('/api/recommendations/runs')
          .set(asUser(ids.budi))
          .expect(401);
      });

      it.each(READS)('a bearer token still opens GET %s', async (path) => {
        await http().get(path).set(asBearer(areaToken)).expect(200);
      });

      it('login still works without the header', async () => {
        const token = await loginToken(app, SEED_USERS.regional);
        await http().get('/api/me').set(asBearer(token)).expect(200);
        await http().post('/api/auth/logout').set(asBearer(token)).expect(204);
      });
    });

    describe.each([true, false])(
      'bearer wins over X-User-Id (header allowed: %s)',
      (allowed) => {
        beforeAll(() => allowHeader(allowed));

        it('a token plus the header of another user acts as the token owner', async () => {
          const res = await http()
            .get('/api/me')
            .set(asBearer(budiToken))
            .set(asUser(ids.regional))
            .expect(200);
          expect(res.body.id).toBe(ids.budi);
          // The Regional header does not widen the UKO token to the area dashboard.
          await http()
            .get('/api/areas/MEDAN-1')
            .set(asBearer(budiToken))
            .set(asUser(ids.regional))
            .expect(403);
        });

        it('an invalid token is 401 and does not fall back to the header', async () => {
          await http()
            .get('/api/me')
            .set(asBearer('not-a-real-token'))
            .set(asUser(ids.areaMedan1))
            .expect(401);
        });
      },
    );
  },
);
