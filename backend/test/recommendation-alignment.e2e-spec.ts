import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ScoreScope } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { SCORE_WEIGHTS } from './../src/recommendations/recommendations.constants.js';
import { assertLocalDatabase, RunCleanup } from './support/security.js';
import { SEED_USERS } from './support/seed-users.js';

const INGEST_KEY = 'test-ingest-key';
const W = SCORE_WEIGHTS;
const round = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * Alignment of AI recommendations between the UKO (bottom-up) and their leaders (top-down), through the score
 * weights: a pick by a UKO raises the recommendation's user, area, region and global scores (DB trigger), and the
 * next run of every other UKO ranks it by base + user·1 + area·0.5 + region·0.25 + global·0.1, so offices closer
 * in the hierarchy follow the pick more strongly. The leaders' selection views must show the same picks within
 * their own jurisdiction.
 *
 * Seed hierarchy: Budi (UKO 1005), Sari (1007) and Andi (1001) in MEDAN-1; Hendra (1027) in MEDAN-2, same REGION-1;
 * Maya (1074) in PALEMBANG-1, REGION-2. Each test run creates its own two recommendations, so their scores start
 * at 0 and the expected values are exact on any seeded database; the suite removes what it created afterwards.
 */
describe.skipIf(!process.env.DATABASE_URL)(
  'Recommendation alignment (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let cleanup: RunCleanup;
    const ids: Record<string, string> = {};
    const scope: Record<string, { areaId: bigint; regionId: bigint }> = {};
    const tag = `${Date.now()}`;
    const rec = { a: '', b: '' };

    const http = () => request(app.getHttpServer());
    const as = (email: string) => ({ 'X-User-Id': ids[email] });
    const { budi, sari, andi, hendra, maya } = SEED_USERS;
    const { areaMedan1, areaMedan2, regional } = SEED_USERS;
    const UKO: Record<string, string> = {
      [budi]: '1005',
      [sari]: '1007',
      [andi]: '1001',
      [hendra]: '1027',
      [maya]: '1074',
    };

    /** Ingests an AI run for the user's UKO and returns it as that user sees it. */
    async function ingestRun(
      email: string,
      recommendations: Array<Record<string, unknown>>,
    ) {
      const { body } = await http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send({
          ukoCode: UKO[email],
          periodStart: '2026-10-01',
          periodEnd: '2026-10-31',
          summaryText: `Alignment ${tag}`,
          modelVersion: 'alignment-test',
          clusters: [{ label: `Alignment ${tag}`, recommendations }],
        })
        .expect(201);
      const { body: run } = await http()
        .get(`/api/recommendations/runs/${body.id}`)
        .set(as(email))
        .expect(200);
      return run as {
        id: string;
        clusters: Array<{
          items: Array<{
            id: string;
            recommendationId: string;
            displayScore: number;
            rank: number;
          }>;
        }>;
      };
    }

    /** Run of the two test recommendations, A with `baseA` and B with `baseB`, A listed first. */
    const runOfAB = (email: string, baseA: number, baseB: number) =>
      ingestRun(email, [
        { recommendationId: rec.a, baseScore: baseA },
        { recommendationId: rec.b, baseScore: baseB },
      ]);

    const item = (
      run: Awaited<ReturnType<typeof ingestRun>>,
      recommendationId: string,
    ) =>
      run.clusters[0].items.find(
        (i) => i.recommendationId === recommendationId,
      )!;

    const pick = (email: string, run: Awaited<ReturnType<typeof ingestRun>>) =>
      http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as(email))
        .send({ itemIds: [item(run, rec.b).id] })
        .expect(201);

    /** Stored score of B for a scope, from the selection trigger. */
    async function scoreOfB(where: {
      scope: ScoreScope;
      userId?: bigint;
      areaId?: bigint;
      regionId?: bigint;
    }) {
      const row = await prisma.recommendationScore.findFirst({
        where: { recommendationId: BigInt(rec.b), ...where },
      });
      return row ? Number(row.score) : 0;
    }

    /** How many picks of B a leader sees for a UKO in the selection history (top-down view). */
    async function picksOfBSeenBy(leader: string, ukoCode: string) {
      const { body } = await http()
        .get(`/api/selections?ukoCode=${ukoCode}&pageSize=100`)
        .set(as(leader))
        .expect(200);
      return (body.items as Array<{ recommendation: { id: string } }>).filter(
        (s) => s.recommendation.id === rec.b,
      ).length;
    }

    beforeAll(async () => {
      assertLocalDatabase();
      process.env.INGEST_API_KEY = INGEST_KEY;
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
      prisma = app.get(PrismaService);
      // The runs, picks and scores of this suite are removed afterwards: the seed users' LLM runs would otherwise
      // become their current run, and the picks and scores would show up in the suites that run later.
      cleanup = new RunCleanup(prisma);
      await cleanup.begin();

      const users = await prisma.user.findMany({
        where: { email: { in: Object.values(SEED_USERS) } },
      });
      for (const user of users) {
        ids[user.email] = user.id.toString();
        if (user.areaId && user.regionId) {
          scope[user.email] = { areaId: user.areaId, regionId: user.regionId };
        }
      }

      // Two new recommendations, equal base score: without any pick, the first one listed ranks first.
      const run = await ingestRun(budi, [
        {
          title: `Alignment A ${tag}`,
          body: 'Rekomendasi uji A',
          baseScore: 1,
        },
        {
          title: `Alignment B ${tag}`,
          body: 'Rekomendasi uji B',
          baseScore: 1,
        },
      ]);
      const [first, second] = run.clusters[0].items;
      rec.a = first.recommendationId;
      rec.b = second.recommendationId;
    });

    afterAll(async () => {
      await cleanup.cleanup();
      await app.close();
    });

    it('ranks by base score alone before anyone picks', async () => {
      const run = await runOfAB(sari, 1, 1);
      expect(item(run, rec.a)).toMatchObject({ displayScore: 1, rank: 1 });
      expect(item(run, rec.b)).toMatchObject({ displayScore: 1, rank: 2 });
    });

    it('bottom-up: one UKO pick raises the user, area, region and global scores by one', async () => {
      await pick(budi, await runOfAB(budi, 1, 1));

      const { areaId, regionId } = scope[budi];
      expect(
        await scoreOfB({ scope: ScoreScope.user, userId: BigInt(ids[budi]) }),
      ).toBe(1);
      expect(await scoreOfB({ scope: ScoreScope.area, areaId })).toBe(1);
      expect(await scoreOfB({ scope: ScoreScope.region, regionId })).toBe(1);
      expect(await scoreOfB({ scope: ScoreScope.global })).toBe(1);
      // Nothing for the scopes the UKO does not belong to.
      expect(
        await scoreOfB({
          scope: ScoreScope.area,
          areaId: scope[hendra].areaId,
        }),
      ).toBe(0);
      expect(
        await scoreOfB({
          scope: ScoreScope.region,
          regionId: scope[maya].regionId,
        }),
      ).toBe(0);
    });

    it('top-down: every UKO gets the weighted boost of the scopes it shares with the picker', async () => {
      const expected: Array<[string, number]> = [
        [budi, 1 + W.user + W.area + W.region + W.global], // the picker itself
        [sari, 1 + W.area + W.region + W.global], // same area
        [hendra, 1 + W.region + W.global], // other area, same region
        [maya, 1 + W.global], // other region
      ];
      const boosts: number[] = [];
      for (const [email, score] of expected) {
        const run = await runOfAB(email, 1, 1);
        expect(item(run, rec.b).displayScore).toBe(round(score));
        expect(item(run, rec.a).displayScore).toBe(1);
        expect(item(run, rec.b).rank).toBe(1);
        boosts.push(item(run, rec.b).displayScore);
      }
      // Closer in the hierarchy, stronger alignment.
      expect(boosts).toEqual([...boosts].sort((x, y) => y - x));
      expect(new Set(boosts).size).toBe(boosts.length);
    });

    it('top-down: the weights decide whether a pick outranks a stronger base score', async () => {
      // A's base is 0.3 higher: the area and region weights overcome it, the global weight alone does not.
      const baseA = 1.3;
      for (const [email, bWins] of [
        [sari, true],
        [hendra, true],
        [maya, false],
      ] as const) {
        const run = await runOfAB(email, baseA, 1);
        expect(item(run, rec.b).rank === 1).toBe(bWins);
        expect(item(run, rec.a).displayScore).toBe(baseA);
      }
    });

    it('bottom-up consensus: more picks in an area pull its other UKO further', async () => {
      await pick(sari, await runOfAB(sari, 1, 1));
      const { areaId, regionId } = scope[sari];
      expect(await scoreOfB({ scope: ScoreScope.area, areaId })).toBe(2);
      expect(await scoreOfB({ scope: ScoreScope.region, regionId })).toBe(2);
      expect(await scoreOfB({ scope: ScoreScope.global })).toBe(2);

      // Andi has not picked anything: his run follows the two picks of his area.
      const andiRun = await runOfAB(andi, 1, 1);
      expect(item(andiRun, rec.b).displayScore).toBe(
        round(1 + 2 * (W.area + W.region + W.global)),
      );
      // Hendra shares only the region: twice the region and global boost, no area boost.
      const hendraRun = await runOfAB(hendra, 1, 1);
      expect(item(hendraRun, rec.b).displayScore).toBe(
        round(1 + 2 * (W.region + W.global)),
      );
    });

    it('leaders see the same picks as the scores, each within their own jurisdiction', async () => {
      // Area MEDAN-1 and the region see the picks of Budi and Sari; area MEDAN-2 sees none of them.
      expect(await picksOfBSeenBy(areaMedan1, UKO[budi])).toBe(1);
      expect(await picksOfBSeenBy(areaMedan1, UKO[sari])).toBe(1);
      expect(await picksOfBSeenBy(regional, UKO[budi])).toBe(1);
      expect(await picksOfBSeenBy(regional, UKO[sari])).toBe(1);
      expect(await picksOfBSeenBy(areaMedan2, UKO[budi])).toBe(0);

      // The picks the leaders see add up to the area and region scores that drive the ranking.
      const { areaId, regionId } = scope[budi];
      const seenByArea =
        (await picksOfBSeenBy(areaMedan1, UKO[budi])) +
        (await picksOfBSeenBy(areaMedan1, UKO[sari]));
      expect(await scoreOfB({ scope: ScoreScope.area, areaId })).toBe(
        seenByArea,
      );
      expect(await scoreOfB({ scope: ScoreScope.region, regionId })).toBe(
        seenByArea,
      );
    });
  },
);
