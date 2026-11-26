import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from './../src/prisma/prisma.service.js';
import {
  asUser,
  assertLocalDatabase,
  createApp,
  ensureSelection,
  MEDAN1_CODES,
  PALEMBANG1_CODES,
  REGION1_CODES,
  REGION1_NAME,
  REGION2_CODES,
  REGION2_NAME,
  RunCleanup,
  seedUserIds,
  SeedUser,
  TempUserPool,
  TempUsers,
  UKOS_PER_REGION,
} from './support/security.js';

type Actor = SeedUser | keyof TempUsers;
interface Summary {
  code: string;
  region: string;
}
interface HistoryItem {
  user: { id: string };
  uko: { code: string } | null;
  area: { code: string };
}

/** Area Medan 1 on 2026-10-31, summed by hand from ml/data (also in docs/kontrak-data-dashboard-uko.md). */
const MEDAN1_TOTALS = {
  unitCount: 16,
  loanUnitCount: 12,
  dpkIws: 3_116_169_024_785,
  totalOs: 2_952_175_321_580,
};

describe.skipIf(!process.env.DATABASE_URL)(
  'Security: jurisdiction, parameter tampering and aggregates (e2e, S2, S4, S5)',
  () => {
    let app: INestApplication;
    let ids: Record<Actor, string>;
    let pool: TempUserPool;
    let runs: RunCleanup;
    let mayaRunId: string;
    const http = () => request(app.getHttpServer());
    const as = (actor: Actor) => asUser(ids[actor]);
    const codes = (body: Summary[]) => body.map((u) => u.code).sort();

    beforeAll(async () => {
      assertLocalDatabase();
      app = await createApp();
      const prisma = app.get(PrismaService);
      runs = new RunCleanup(prisma);
      await runs.begin();
      pool = new TempUserPool(prisma);
      const temp = await pool.create();
      ids = { ...(await seedUserIds(prisma)), ...temp };
      // Selection history in both regions, so cross-region filtering has something to hide.
      mayaRunId = await ensureSelection(app, ids.maya);
      await ensureSelection(app, ids.sari);
    });

    afterAll(async () => {
      await runs.cleanup();
      const remaining = await pool.cleanup();
      await app.close();
      expect(remaining).toBe(pool.usersBefore);
    });

    describe('S2 GET /api/uko lists only the caller jurisdiction', () => {
      it.each([
        ['budi', ['1005']],
        ['maya', ['1074']],
        ['areaMedan1', MEDAN1_CODES],
        ['areaPalembang1', PALEMBANG1_CODES],
      ] as [Actor, string[]][])('%s', async (actor, expected) => {
        const res = await http().get('/api/uko').set(as(actor)).expect(200);
        expect(codes(res.body)).toEqual(expected);
      });

      it.each([
        ['regional', REGION1_NAME],
        ['regional2', REGION2_NAME],
      ] as [Actor, string][])(
        '%s sees exactly its own region',
        async (actor, region) => {
          const res = await http().get('/api/uko').set(as(actor)).expect(200);
          expect(res.body).toHaveLength(UKOS_PER_REGION);
          expect(res.body.filter((u: Summary) => u.region !== region)).toEqual(
            [],
          );
          expect(codes(res.body)).toEqual(
            region === REGION1_NAME ? REGION1_CODES : REGION2_CODES,
          );
        },
      );
    });

    describe('S2 GET /api/uko/:code: 403 outside the jurisdiction, 404 unknown', () => {
      it.each([
        ['budi', '1005', 200, 'own UKO'],
        ['budi', '1007', 403, 'another UKO in the same area'],
        ['budi', '1074', 403, 'a UKO in another region'],
        ['areaMedan1', '1001', 200, 'a UKO in the own area'],
        ['areaMedan1', '1027', 403, 'another area, same region'],
        ['areaMedan1', '1074', 403, 'another region'],
        ['areaPalembang1', '1074', 200, 'own area in region 2'],
        ['areaPalembang1', '1005', 403, 'cross-region, region 2 to region 1'],
        ['regional', '1027', 200, 'any area in the own region'],
        ['regional', '1074', 403, 'another region'],
        ['regional2', '1074', 200, 'own region 2'],
        ['regional2', '1005', 403, 'cross-region, region 2 to region 1'],
        ['areaMedan1', '9999', 404, 'unknown code'],
        ['regional2', '9999', 404, 'unknown code'],
      ] as [Actor, string, number, string][])(
        '%s -> %s is %i (%s)',
        async (actor, code, status) => {
          await http().get(`/api/uko/${code}`).set(as(actor)).expect(status);
        },
      );
    });

    it('S2 every Region 2 UKO opens for the Region 2 head and is 403 for the Region 1 head', async () => {
      const wrong: string[] = [];
      for (const code of REGION2_CODES) {
        const own = await http().get(`/api/uko/${code}`).set(as('regional2'));
        const foreign = await http()
          .get(`/api/uko/${code}`)
          .set(as('regional'));
        if (own.status !== 200)
          wrong.push(`regional2 ${code} -> ${own.status}`);
        if (foreign.status !== 403)
          wrong.push(`regional ${code} -> ${foreign.status}`);
      }
      expect(wrong).toEqual([]);
    });

    describe('S2 selection history and stats stay inside the jurisdiction', () => {
      // A Regional Head is checked against every UKO code of its region, not one area.
      const inRegion = (codes: string[]) => (i: HistoryItem) =>
        codes.includes(i.uko?.code ?? '');
      const scopes: [Actor, (item: HistoryItem) => boolean][] = [
        ['areaMedan1', (i) => i.area.code === 'MEDAN-1'],
        ['areaPalembang1', (i) => i.area.code === 'PALEMBANG-1'],
        ['regional', inRegion(REGION1_CODES)],
        ['regional2', inRegion(REGION2_CODES)],
      ];

      it.each(scopes)(
        '%s history holds no foreign entry',
        async (actor, inScope) => {
          const res = await http()
            .get('/api/selections?pageSize=100')
            .set(as(actor))
            .expect(200);
          expect(
            res.body.items.filter((i: HistoryItem) => !inScope(i)),
          ).toEqual([]);
        },
      );

      it('cross-region data exists and is hidden from the other region', async () => {
        const mayaCode = (body: { items: HistoryItem[] }) =>
          body.items.some((i) => i.uko?.code === '1074');
        const region2 = await http()
          .get('/api/selections?pageSize=100')
          .set(as('regional2'));
        const region1 = await http()
          .get('/api/selections?pageSize=100')
          .set(as('regional'));
        expect(mayaCode(region2.body)).toBe(true);
        expect(mayaCode(region1.body)).toBe(false);
      });

      it('a UKO sees only its own selections', async () => {
        const res = await http()
          .get('/api/selections?pageSize=100')
          .set(as('sari'))
          .expect(200);
        expect(res.body.items.length).toBeGreaterThan(0);
        expect(
          res.body.items.filter((i: HistoryItem) => i.user.id !== ids.sari),
        ).toEqual([]);
      });

      it.each([
        'sari',
        'maya',
        'areaMedan1',
        'areaPalembang1',
        'regional',
        'regional2',
      ] as Actor[])(
        '%s stats count the same rows as the history',
        async (actor) => {
          const history = await http()
            .get('/api/selections')
            .set(as(actor))
            .expect(200);
          const stats = await http()
            .get('/api/selections/stats')
            .set(as(actor))
            .expect(200);
          expect(stats.body.totalSelections).toBe(history.body.total);
        },
      );
    });

    describe('Run and filter outside the jurisdiction (OPEN QUESTION Q6, Q7)', () => {
      // Invariant (strict): another UKO's run is never served and none of its content leaks.
      it('another UKO never gets 200 or any content of the run', async () => {
        const res = await http()
          .get(`/api/recommendations/runs/${mayaRunId}`)
          .set(as('budi'));
        expect(res.status).not.toBe(200);
        expect(res.body.clusters).toBeUndefined();
        expect(JSON.stringify(res.body)).not.toContain('1074');
      });

      // MISMATCH + OPEN QUESTION Q6: BAB 4.1 says data outside the scope is 403; the engine answers
      // 404 "Run not found" because it looks the run up by id and owner together.
      it.skip('Q6 another UKO run is 403 as BAB 4.1 states (engine: 404)', async () => {
        await http()
          .get(`/api/recommendations/runs/${mayaRunId}`)
          .set(as('budi'))
          .expect(403);
      });

      // Accepted for now: 200 with an empty or scope-limited list. Strict: nothing outside the scope.
      it.each([
        ['areaMedan1', '/api/selections?areaCode=PALEMBANG-1'],
        ['areaMedan1', '/api/selections?ukoCode=1074'],
        ['regional', '/api/selections?areaCode=PALEMBANG-1'],
        ['budi', '/api/selections?ukoCode=1074'],
      ] as [Actor, string][])('%s %s leaks nothing', async (actor, path) => {
        const res = await http().get(path).set(as(actor));
        expect([200, 403]).toContain(res.status);
        if (res.status === 200) expect(res.body.items).toEqual([]);
      });

      it('a foreign userId filter returns nothing', async () => {
        const res = await http()
          .get(`/api/selections?userId=${ids.maya}`)
          .set(as('areaMedan1'))
          .expect(200);
        expect(res.body.items).toEqual([]);
      });

      // OPEN QUESTION Q7: the document asks 403 for a filter outside the scope; the engine answers
      // 200 with an empty list (no data leaks).
      it.skip('Q7 a filter outside the scope is 403 as the document states (engine: 200, empty)', async () => {
        await http()
          .get('/api/selections?areaCode=PALEMBANG-1')
          .set(as('areaMedan1'))
          .expect(403);
      });
    });

    describe('S4 parameter and header tampering never widens the scope', () => {
      it.each([
        ['1005/', 200, 'trailing slash serves the same in-scope UKO'],
        ['%31005', 200, 'percent-encoded "1" decodes to 1005'],
        ['..%2F1074', 404, 'dot segment is not resolved'],
        ['%201005', 404, 'leading space is not trimmed'],
        ['1074;1005', 404, 'list separator'],
        [`${'9'.repeat(500)}`, 404, 'very long code'],
      ] as [string, number, string][])(
        'area Medan 1 asks %s -> %i (%s)',
        async (code, status) => {
          const res = await http()
            .get(`/api/uko/${code}`)
            .set(as('areaMedan1'));
          expect(res.status).toBe(status);
          if (res.status === 200)
            expect(MEDAN1_CODES).toContain(res.body.uko.code);
        },
      );

      // Invariant (strict): a NUL byte in the code never serves data.
      it('area Medan 1 asks 1074%00 (NUL byte) -> never 2xx', async () => {
        const res = await http().get('/api/uko/1074%00').set(as('areaMedan1'));
        expect(res.status).toBeGreaterThanOrEqual(400);
      });

      // SECURITY FINDING F3: a NUL byte in :code reaches Postgres, which rejects it ("invalid byte
      // sequence for encoding UTF8: 0x00"), and the request ends in 500 instead of 404.
      // Repro: curl -H "X-User-Id: 2" http://localhost:3000/api/uko/1074%00  -> 500
      it.skip('F3 a NUL byte in :code is 404 (engine: 500)', async () => {
        await http().get('/api/uko/1074%00').set(as('areaMedan1')).expect(404);
      });

      it('area codes are matched case-insensitively, without widening', async () => {
        await http()
          .get('/api/areas/medan-1')
          .set(as('areaMedan1'))
          .expect(200);
        await http()
          .get('/api/areas/palembang-1')
          .set(as('areaMedan1'))
          .expect(403);
      });

      it('scope-widening query parameters are ignored on GET /api/uko', async () => {
        const plain = await http()
          .get('/api/uko')
          .set(as('areaMedan1'))
          .expect(200);
        const widened = await http()
          .get(
            `/api/uko?area=PALEMBANG-1&region=REGION-2&uko=1074&userId=${ids.maya}&role=regional`,
          )
          .set(as('areaMedan1'))
          .expect(200);
        expect(codes(widened.body)).toEqual(codes(plain.body));
      });

      it('unknown query parameters on selections are rejected with 400', async () => {
        for (const query of [
          'region=REGION-2',
          'role=regional',
          'area=PALEMBANG-1',
        ]) {
          await http()
            .get(`/api/selections?${query}`)
            .set(as('areaMedan1'))
            .expect(400);
        }
      });

      it('identity or scope headers other than X-User-Id change nothing', async () => {
        const headers = {
          'X-Role': 'regional',
          'X-Area': 'PALEMBANG-1',
          'X-Region': 'REGION-2',
          'X-Uko-Code': '1074',
          'X-Forwarded-User': ids.regional2,
        };
        await http()
          .get('/api/uko/1074')
          .set(as('areaMedan1'))
          .set(headers)
          .expect(403);
        const list = await http()
          .get('/api/uko')
          .set(as('areaMedan1'))
          .set(headers)
          .expect(200);
        expect(codes(list.body)).toEqual(MEDAN1_CODES);
        await http()
          .get('/api/recommendations/current')
          .set(as('areaMedan1'))
          .set(headers)
          .expect(403);
      });
    });

    describe('Area aggregate GET /api/areas/:code and drill-down access', () => {
      const MEDAN2_CODES = Array.from({ length: 16 }, (_, i) =>
        String(1017 + i),
      );

      it.each([
        ['areaMedan1', 'MEDAN-1', 200, 'own area'],
        ['areaMedan1', 'MEDAN-2', 403, 'another area, same region'],
        ['areaMedan1', 'PALEMBANG-1', 403, 'another region'],
        ['areaPalembang1', 'PALEMBANG-1', 200, 'own area in region 2'],
        [
          'areaPalembang1',
          'MEDAN-1',
          403,
          'cross-region, region 2 to region 1',
        ],
        ['regional', 'MEDAN-2', 200, 'read-only, any area in the own region'],
        ['regional', 'PALEMBANG-1', 403, 'another region'],
        ['regional2', 'PALEMBANG-1', 200, 'read-only, own region 2'],
        ['regional2', 'MEDAN-1', 403, 'cross-region, region 2 to region 1'],
        ['budi', 'MEDAN-1', 403, 'UKO has no access to the area dashboard'],
        ['maya', 'PALEMBANG-1', 403, 'UKO has no access to the area dashboard'],
        ['areaMedan1', 'NOPE', 404, 'unknown area'],
      ] as [Actor, string, number, string][])(
        '%s -> %s is %i (%s)',
        async (actor, code, status) => {
          await http().get(`/api/areas/${code}`).set(as(actor)).expect(status);
        },
      );

      it.each([
        ['no header', {}],
        ['malformed header', { 'X-User-Id': 'abc' }],
        ['unknown user', { 'X-User-Id': '999999999' }],
      ] as [string, Record<string, string>][])(
        '%s is 401 on the area aggregate',
        async (_label, headers) => {
          await http().get('/api/areas/MEDAN-1').set(headers).expect(401);
        },
      );

      it('an inactive Area Head of the same area is 401 (Q1)', async () => {
        await http()
          .get('/api/areas/MEDAN-1')
          .set(as('inactiveArea'))
          .expect(401);
      });

      it.each([
        ['regional', 'MEDAN-2', MEDAN2_CODES],
        ['regional2', 'PALEMBANG-1', PALEMBANG1_CODES],
        ['areaPalembang1', 'PALEMBANG-1', PALEMBANG1_CODES],
      ] as [Actor, string, string[]][])(
        '%s aggregate of %s lists only that area units',
        async (actor, code, expected) => {
          const res = await http()
            .get(`/api/areas/${code}`)
            .set(as(actor))
            .expect(200);
          expect(res.body.units.map((u: { code: string }) => u.code)).toEqual(
            expected,
          );
          expect(res.body.totals.unitCount).toBe(expected.length);
        },
      );

      it('AC-01 every unit of the aggregate opens read-only for all three periods', async () => {
        const { body } = await http()
          .get('/api/areas/MEDAN-1')
          .set(as('areaMedan1'))
          .expect(200);
        const failures: string[] = [];
        for (const { code } of body.units as { code: string }[]) {
          for (const period of ['dtd', 'mtd', 'mom', 'ytd', 'yoy']) {
            const res = await http()
              .get(`/api/uko/${code}?period=${period}`)
              .set(as('areaMedan1'));
            if (
              res.status !== 200 ||
              res.body.uko.code !== code ||
              res.body.period.active !== period
            ) {
              failures.push(`${code} ${period} -> ${res.status}`);
            }
          }
        }
        expect(failures).toEqual([]);
      });

      it('drill-down from the aggregate into a unit of another area is 403 for every period', async () => {
        for (const period of ['dtd', 'mtd', 'mom', 'ytd', 'yoy']) {
          await http()
            .get(`/api/uko/1027?period=${period}`)
            .set(as('areaMedan1'))
            .expect(403);
          await http()
            .get(`/api/uko/1005?period=${period}`)
            .set(as('areaPalembang1'))
            .expect(403);
        }
      });

      // Needs EWS alerts in the database (POST /api/ingest/ews); skipped, not passed, when there are none.
      it('AC-03 a drill-down lists the reason of every Warning or Critical alert', async (ctx) => {
        const { body } = await http()
          .get('/api/uko/1005?period=dtd')
          .set(as('areaMedan1'))
          .expect(200);
        const actionable = body.alerts.filter(
          (a: { severity: string }) =>
            a.severity === 'warning' || a.severity === 'critical',
        );
        if (!actionable.length) ctx.skip('no EWS alerts ingested for UKO 1005');
        for (const alert of actionable) {
          expect(alert.title).toEqual(expect.any(String));
          expect(alert.description.length).toBeGreaterThan(0);
        }
      });
    });

    describe('S5 area aggregates use only units inside the jurisdiction', () => {
      interface Unit {
        code: string;
        hasLoans: boolean;
        dpkIws: { value: number };
        dpkNws: { value: number };
        totalOs: { value: number } | null;
        npl: { value: number | null } | null;
      }
      let dashboard: {
        totals: Record<string, { value: number } | number>;
        units: Unit[];
      };

      beforeAll(async () => {
        dashboard = (
          await http()
            .get('/api/areas/MEDAN-1')
            .set(as('areaMedan1'))
            .expect(200)
        ).body;
      });

      const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

      it('lists every unit of the area exactly once', () => {
        const unitCodes = dashboard.units.map((u) => u.code);
        expect(unitCodes).toEqual(MEDAN1_CODES);
        expect(new Set(unitCodes).size).toBe(unitCodes.length);
      });

      it('matches the totals summed by hand from ml/data', () => {
        const t = dashboard.totals as Record<string, never>;
        expect(t.unitCount).toBe(MEDAN1_TOTALS.unitCount);
        expect(t.loanUnitCount).toBe(MEDAN1_TOTALS.loanUnitCount);
        expect((t.dpkIws as { value: number }).value).toBe(
          MEDAN1_TOTALS.dpkIws,
        );
        expect((t.totalOs as { value: number }).value).toBe(
          MEDAN1_TOTALS.totalOs,
        );
      });

      it('totals equal the sum of the listed units (no double counting)', () => {
        const t = dashboard.totals as Record<string, { value: number }>;
        const loans = dashboard.units.filter((u) => u.hasLoans);
        expect(t.dpkIws.value).toBe(
          sum(dashboard.units.map((u) => u.dpkIws.value)),
        );
        expect(t.dpkNws.value).toBe(
          sum(dashboard.units.map((u) => u.dpkNws.value)),
        );
        expect(t.totalOs.value).toBe(sum(loans.map((u) => u.totalOs!.value)));
      });

      it('AC-02 a unit total loan equals Mikro + Small + Konsumer (Medium is 0 for every unit)', async () => {
        for (const code of ['1001', '1005']) {
          const { body } = await http()
            .get(`/api/uko/${code}?period=dtd`)
            .set(as('areaMedan1'))
            .expect(200);
          const latest = (id: string) =>
            body.loanBreakdown[id].points.at(-1).value as number;
          const kredit = body.kpis.find(
            (k: { id: string }) => k.id === 'kredit',
          ).value;
          expect(latest('medium')).toBe(0);
          expect(kredit).toBe(
            latest('mikro') + latest('small') + latest('konsumer'),
          );
        }
      });

      // OPEN QUESTION Q4: AC-02 adds Medium at area level, but Medium OS exists only on the two
      // Regional Office rows of ml/data, which belong to no area; the area total cannot include it.
      it.todo(
        'Q4 area Total Pinjaman = Mikro + Small + Konsumer + Medium (no Medium inside any area)',
      );

      it('NPL of the area is the OS-weighted average of its loan units (engine behaviour)', () => {
        const loans = dashboard.units.filter((u) => u.hasLoans);
        const os = sum(loans.map((u) => u.totalOs!.value));
        const weighted =
          sum(loans.map((u) => (u.npl!.value ?? 0) * u.totalOs!.value)) / os;
        const t = dashboard.totals as Record<string, { value: number }>;
        expect(t.npl.value).toBeCloseTo(weighted, 10);
      });

      // OPEN QUESTION Q3: the document says "rata-rata rasio NPL Area"; the engine weights by OS.
      it.todo(
        'Q3 confirm the area NPL is OS-weighted rather than a simple average of units',
      );

      it('no name or code of another area appears in 200, 403 or 404 bodies', async () => {
        // Names as words; UKO codes only as JSON values, so digits inside amounts do not match.
        const foreign = [
          'Palembang',
          'Medan 2',
          'MEDAN-2',
          'Deli',
          'Region 2',
          ...PALEMBANG1_CODES.map((code) => `"${code}"`),
        ];
        const bodies = [
          JSON.stringify(dashboard),
          (await http().get('/api/uko/1074').set(as('areaMedan1')).expect(403))
            .text,
          (
            await http()
              .get('/api/areas/PALEMBANG-1')
              .set(as('areaMedan1'))
              .expect(403)
          ).text,
          (await http().get('/api/uko/9999').set(as('areaMedan1')).expect(404))
            .text,
          (
            await http()
              .get('/api/areas/NOPE')
              .set(as('areaMedan1'))
              .expect(404)
          ).text,
        ];
        for (const [index, body] of bodies.entries()) {
          expect({
            index,
            leaked: foreign.filter((word) => body.includes(word)),
          }).toEqual({
            index,
            leaked: [],
          });
        }
      });

      it('a Regional Head lists only the areas of its own region', async () => {
        const region1 = await http()
          .get('/api/areas')
          .set(as('regional'))
          .expect(200);
        const region2 = await http()
          .get('/api/areas')
          .set(as('regional2'))
          .expect(200);
        expect(
          region1.body.map((a: { code: string }) => a.code).sort(),
        ).toEqual(['DELI', 'MEDAN-1', 'MEDAN-2', 'PEMATANGSIANTAR']);
        expect(
          region2.body.map((a: { code: string }) => a.code).sort(),
        ).toEqual(['BENGKULU', 'LAMPUNG', 'PALEMBANG-1', 'PALEMBANG-2']);
      });
    });
  },
);
