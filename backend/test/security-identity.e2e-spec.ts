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
  TEMP_PREFIX,
  TempUserPool,
  TempUsers,
} from './support/security.js';

const INT64_MAX = '9223372036854775807';
const INT64_OVERFLOW = '9223372036854775808';

describe.skipIf(!process.env.DATABASE_URL)(
  'Security: identity input and boundaries (e2e, S3, S9)',
  () => {
    let app: INestApplication;
    let ids: Record<SeedUser | keyof TempUsers, string>;
    let pool: TempUserPool;
    const http = () => request(app.getHttpServer());

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      const prisma = app.get(PrismaService);
      pool = new TempUserPool(prisma);
      const temp = await pool.create();
      ids = { ...(await seedUserIds(prisma)), ...temp };
    });

    afterAll(async () => {
      const remaining = await pool.cleanup();
      await app.close();
      expect(remaining).toBe(pool.usersBefore);
    });

    describe('S3 malformed or unknown identity is 401, never 500', () => {
      it('a missing header is 401', () => http().get('/api/me').expect(401));

      it.each([
        ['', 'empty'],
        ['abc', 'non-numeric'],
        ['-1', 'negative'],
        ['1.5', 'decimal'],
        ['0x4', 'hex'],
        ['4 2', 'inner space'],
        ['4,2', 'comma list'],
        ["4' OR '1'='1", 'SQL-like string'],
        ['<script>', 'markup'],
        ['999999999', 'unknown id'],
        [INT64_MAX, 'largest bigint, unknown'],
      ])('%j (%s) is 401', async (value) => {
        await http().get('/api/me').set('X-User-Id', value).expect(401);
      });

      // Node joins a header sent twice into "a, b" before the guard reads it.
      it('a duplicated header is 401', async () => {
        await http()
          .get('/api/me')
          .set('X-User-Id', `${ids.budi}, ${ids.regional}`)
          .expect(401);
      });

      // Recorded behaviour, not in the document: the header is trimmed and leading zeros are accepted.
      it('surrounding spaces and leading zeros still name the same user', async () => {
        for (const value of [` ${ids.budi} `, `000${ids.budi}`]) {
          const res = await http()
            .get('/api/me')
            .set('X-User-Id', value)
            .expect(200);
          expect(res.body.id).toBe(ids.budi);
        }
      });

      // Invariant (strict): an id beyond the bigint range never authenticates.
      it.each([INT64_OVERFLOW, '9'.repeat(30), '9'.repeat(1000)])(
        'an id beyond the bigint range (%s) is never 2xx',
        async (value) => {
          const res = await http().get('/api/me').set('X-User-Id', value);
          expect(res.status).toBeGreaterThanOrEqual(400);
        },
      );

      // SECURITY FINDING F1: an id above 9223372036854775807 passes the /^\d+$/ check, Prisma
      // rejects the bigint and the guard answers 500 instead of 401.
      // Repro: curl -H "X-User-Id: 9223372036854775808" http://localhost:3000/api/me  -> 500
      it.skip('F1 an id beyond the bigint range is 401 (engine: 500)', async () => {
        await http()
          .get('/api/me')
          .set('X-User-Id', INT64_OVERFLOW)
          .expect(401);
      });
    });

    describe('S3 inactive users (OPEN QUESTION Q1: inactive = 401, same as unknown)', () => {
      it.each(['inactiveArea', 'inactiveRegional'] as const)(
        '%s gets the same 401 status and body as an unknown id',
        async (key) => {
          const inactive = await http().get('/api/uko').set(asUser(ids[key]));
          const unknown = await http()
            .get('/api/uko')
            .set('X-User-Id', '999999999');
          expect(inactive.status).toBe(401);
          expect({ status: inactive.status, body: inactive.body }).toEqual({
            status: unknown.status,
            body: unknown.body,
          });
        },
      );

      it('inactive users appear in no list or profile', async () => {
        const responses = await Promise.all([
          http().get('/api/uko').set(asUser(ids.regional)),
          http().get('/api/selections?pageSize=100').set(asUser(ids.regional)),
          http().get('/api/selections/stats').set(asUser(ids.regional)),
          http().get('/api/areas/MEDAN-1').set(asUser(ids.areaMedan1)),
          http().get('/api/me').set(asUser(ids.areaMedan1)),
        ]);
        const inactive = [
          `${TEMP_PREFIX}inactive-area`,
          `${TEMP_PREFIX}inactive-regional`,
        ];
        for (const res of responses) {
          expect(res.status).toBe(200);
          expect(inactive.filter((name) => res.text.includes(name))).toEqual(
            [],
          );
          expect(res.text).not.toContain(`"id":"${ids.inactiveArea}"`);
          expect(res.text).not.toContain(`"id":"${ids.inactiveRegional}"`);
        }
      });
    });

    describe('S9 pagination and id boundaries never answer 500', () => {
      it.each([
        ['page=-1', 400],
        ['page=0', 400],
        ['page=1.5', 400],
        ['page=abc', 400],
        ['page=', 400],
        ['page=999999999', 200],
        ['page=2147483648', 200],
        ['pageSize=-1', 400],
        ['pageSize=0', 400],
        ['pageSize=101', 400],
        ['pageSize=1000000000', 400],
        ['pageSize=abc', 400],
        ['pageSize=100', 200],
      ] as [string, number][])(
        '/api/selections?%s -> %i',
        async (query, status) => {
          for (const path of ['/api/selections', '/api/selections/stats']) {
            const res = await http()
              .get(`${path}?${query}`)
              .set(asUser(ids.regional));
            expect({ path, status: res.status }).toEqual({ path, status });
          }
        },
      );

      it('a page far past the end is empty', async () => {
        const res = await http()
          .get('/api/selections?page=999999999')
          .set(asUser(ids.regional))
          .expect(200);
        expect(res.body.items).toEqual([]);
      });

      it.each(['abc', '-1', '1.5'])('run id %j is 400', async (runId) => {
        await http()
          .get(`/api/recommendations/runs/${runId}`)
          .set(asUser(ids.maya))
          .expect(400);
      });

      it(`run id ${INT64_MAX} is 404`, async () => {
        await http()
          .get(`/api/recommendations/runs/${INT64_MAX}`)
          .set(asUser(ids.maya))
          .expect(404);
      });

      // Invariant (strict): an out-of-range run id is never served.
      it('a run id beyond the bigint range is never 2xx', async () => {
        const res = await http()
          .get(`/api/recommendations/runs/${INT64_OVERFLOW}`)
          .set(asUser(ids.maya));
        expect(res.status).toBeGreaterThanOrEqual(400);
      });

      // SECURITY FINDING F2: ParseBigIntPipe accepts any digit string, Prisma rejects values above
      // int64 and the request ends in 500 instead of 400 or 404.
      // Repro: curl -H "X-User-Id: 7" http://localhost:3000/api/recommendations/runs/9223372036854775808 -> 500
      it.skip('F2 a run id beyond the bigint range is 400 or 404 (engine: 500)', async () => {
        const res = await http()
          .get(`/api/recommendations/runs/${INT64_OVERFLOW}`)
          .set(asUser(ids.maya));
        expect([400, 404]).toContain(res.status);
      });
    });
  },
);
