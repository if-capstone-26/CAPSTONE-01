import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { SEED_USERS } from './support/seed-users.js';

const INGEST_KEY = 'test-ingest-key';

describe.skipIf(!process.env.DATABASE_URL)(
  'Recommendations (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    const ids: Record<string, string> = {};

    const as = (email: string) => ({ 'X-User-Id': ids[email] });
    const BUDI = SEED_USERS.budi;
    const SARI = SEED_USERS.sari;
    const HENDRA = SEED_USERS.hendra;
    const AREA_MEDAN1 = SEED_USERS.areaMedan1;
    const AREA_MEDAN2 = SEED_USERS.areaMedan2;
    const REGIONAL = SEED_USERS.regional;

    beforeAll(async () => {
      process.env.INGEST_API_KEY = INGEST_KEY;
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();

      const users = await app.get(PrismaService).user.findMany({
        where: {
          email: {
            in: [BUDI, SARI, HENDRA, AREA_MEDAN1, AREA_MEDAN2, REGIONAL],
          },
        },
      });
      for (const user of users) ids[user.email] = user.id.toString();
    });

    afterAll(async () => {
      await app.close();
    });

    const http = () => request(app.getHttpServer());

    it('rejects requests without a user header', () =>
      http().get('/api/me').expect(401));

    it('returns the caller profile with jurisdiction', () =>
      http()
        .get('/api/me')
        .set(as(BUDI))
        .expect(200)
        .expect(({ body }) => {
          expect(body.uko.code).toBe('1005');
          expect(body.roleLabel).toBe('Pimpinan UKO');
          expect(body.canSelectRecommendations).toBe(true);
        }));

    it('forbids area and regional users from using recommendations', async () => {
      await http()
        .post('/api/recommendations/runs')
        .set(as(AREA_MEDAN1))
        .expect(403);
      await http()
        .get('/api/recommendations/current')
        .set(as(REGIONAL))
        .expect(403);
    });

    it('generates, selects once, and boosts scores for the next run', async () => {
      const { body: run } = await http()
        .post('/api/recommendations/runs')
        .set(as(BUDI))
        .expect(201);
      expect(run.clusters.map((c: { label: string }) => c.label)).toEqual([
        'Penurunan simpanan',
        'Pertumbuhan kredit',
        'Efisiensi biaya',
      ]);
      expect(run.selectedItemIds).toEqual([]);

      await http()
        .get('/api/recommendations/current')
        .set(as(BUDI))
        .expect(200)
        .expect(({ body }) => expect(body.id).toBe(run.id));

      const items = run.clusters.flatMap(
        (c: {
          items: {
            id: string;
            recommendationId: string;
            displayScore: number;
          }[];
        }) => c.items,
      );
      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as(BUDI))
        .send({ itemIds: items.slice(0, 4).map((i: { id: string }) => i.id) })
        .expect(400);

      const picked = items[1];
      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as(BUDI))
        .send({ itemIds: [picked.id], note: 'e2e' })
        .expect(201)
        .expect(({ body }) =>
          expect(body.selectedItemIds).toEqual([picked.id]),
        );

      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as(BUDI))
        .send({ itemIds: [items[0].id] })
        .expect(409);

      await http()
        .post(`/api/recommendations/runs/${run.id}/selections`)
        .set(as(SARI))
        .send({ itemIds: [items[0].id] })
        .expect(404);

      const { body: next } = await http()
        .post('/api/recommendations/runs')
        .set(as(BUDI))
        .expect(201);
      const again = next.clusters
        .flatMap(
          (c: {
            items: { recommendationId: string; displayScore: number }[];
          }) => c.items,
        )
        .find(
          (i: { recommendationId: string }) =>
            i.recommendationId === picked.recommendationId,
        );
      expect(again.displayScore).toBeCloseTo(picked.displayScore + 1.85, 4);
    });

    it('scopes selection history by jurisdiction', async () => {
      const byUko = (body: { items: { uko: { code: string } }[] }) =>
        new Set(body.items.map((i) => i.uko.code));

      const area = await http()
        .get('/api/selections')
        .set(as(AREA_MEDAN1))
        .expect(200);
      expect(byUko(area.body).has('1005')).toBe(true);

      const other = await http()
        .get('/api/selections')
        .set(as(AREA_MEDAN2))
        .expect(200);
      expect(byUko(other.body).has('1005')).toBe(false);

      const regional = await http()
        .get('/api/selections?ukoCode=1005&pageSize=5')
        .set(as(REGIONAL))
        .expect(200);
      expect(regional.body.items.length).toBeGreaterThan(0);
      expect(regional.body.pageSize).toBe(5);

      const own = await http().get('/api/selections').set(as(SARI)).expect(200);
      expect(byUko(own.body).has('1005')).toBe(false);

      await http()
        .get('/api/selections/stats')
        .set(as(AREA_MEDAN1))
        .expect(200)
        .expect(({ body }) => {
          expect(body.totalSelections).toBeGreaterThan(0);
          expect(body.topRecommendations[0].selectionCount).toBeGreaterThan(0);
        });
    });

    it('validates history query params', () =>
      http()
        .get('/api/selections?from=yesterday')
        .set(as(REGIONAL))
        .expect(400));

    it('ingests an ML run with a generated recommendation', async () => {
      const payload = {
        userId: ids[HENDRA],
        periodStart: '2026-09-01',
        periodEnd: '2026-09-08',
        summaryText: 'Ringkasan dari model',
        modelVersion: 'ml-test',
        clusters: [
          {
            templateCode: 'FUNDING_DECLINE',
            recommendations: [
              { title: 'Rekomendasi baru dari model', body: 'Detail' },
            ],
          },
        ],
      };
      await http().post('/api/ingest/runs').send(payload).expect(401);
      await http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send({ ...payload, userId: ids[AREA_MEDAN2] })
        .expect(400);

      const { body } = await http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send(payload)
        .expect(201);

      await http()
        .get(`/api/recommendations/runs/${body.id}`)
        .set(as(HENDRA))
        .expect(200)
        .expect(({ body: run }) => {
          expect(run.modelVersion).toBe('ml-test');
          expect(run.clusters[0].items[0].source).toBe('generated');
        });
    });

    it('ingests an ML run addressed by UKO code', async () => {
      const payload = {
        ukoCode: '1027',
        periodStart: '2026-09-01',
        periodEnd: '2026-09-08',
        summaryText: 'Ringkasan LLM',
        modelVersion: 'llm-test',
        clusters: [
          {
            label: 'CoF tinggi',
            recommendations: [{ title: 'Rekomendasi LLM', body: 'Detail' }],
          },
        ],
      };
      const send = (body: object) =>
        http().post('/api/ingest/runs').set('X-Api-Key', INGEST_KEY).send(body);

      await send({ ...payload, ukoCode: '9999' }).expect(400);
      await send({ ...payload, userId: ids[HENDRA] }).expect(400);
      const { ukoCode: _code, ...withoutTarget } = payload;
      await send(withoutTarget).expect(400);

      const { body } = await send(payload).expect(201);
      await http()
        .get(`/api/recommendations/runs/${body.id}`)
        .set(as(HENDRA))
        .expect(200)
        .expect(({ body: run }) => {
          expect(run.summary).toBe('Ringkasan LLM');
          expect(run.clusters[0].label).toBe('CoF tinggi');
        });
    });

    it('serves the LLM run as current over a newer rule-based run, with details', async () => {
      const title = 'Geser komposisi dana ke CASA.';
      const { body: llm } = await http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send({
          ukoCode: '1027',
          periodStart: '2026-10-01',
          periodEnd: '2026-10-31',
          summaryText: 'CoF di atas batas.',
          modelVersion: 'qwen2.5:7b-instruct+p4',
          metrics: {
            input: { metrics: [{ key: 'cof', label: 'CoF' }] },
            output: {
              metrics: [
                {
                  key: 'cof',
                  urgency: 'critical',
                  trend: 'worsening',
                  insight: 'CoF 3,9% di atas batas 3,5%.',
                },
              ],
              recommendations: [
                {
                  title,
                  related_metrics: ['cof'],
                  priority: 1,
                  urgency: 'critical',
                },
              ],
            },
          },
          clusters: [
            {
              label: 'CoF tinggi',
              recommendations: [{ title, body: 'Urgensi: critical.' }],
            },
          ],
        })
        .expect(201);

      await http()
        .post('/api/recommendations/runs')
        .set(as(HENDRA))
        .expect(201);

      await http()
        .get('/api/recommendations/current')
        .set(as(HENDRA))
        .expect(200)
        .expect(({ body: run }) => {
          expect(run.id).toBe(llm.id);
          expect(run.clusters[0].items[0].details).toEqual({
            urgency: 'critical',
            metrics: [
              {
                key: 'cof',
                label: 'CoF',
                urgency: 'critical',
                trend: 'worsening',
                insight: 'CoF 3,9% di atas batas 3,5%.',
              },
            ],
          });
        });
    });
  },
);
