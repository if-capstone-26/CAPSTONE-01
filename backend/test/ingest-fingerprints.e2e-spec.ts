import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const INGEST_KEY = 'test-ingest-key';
const HASH = 'd'.repeat(64);
const OTHER_HASH = 'e'.repeat(64);

describe.skipIf(!process.env.DATABASE_URL)(
  'Ingest fingerprints (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let code: string;
    const http = () => request(app.getHttpServer());
    const fingerprint = (job: string) =>
      http()
        .get(`/api/ingest/fingerprints/${job}`)
        .set('X-Api-Key', INGEST_KEY);
    const postForecasts = (body: object) =>
      http()
        .post('/api/ingest/forecasts')
        .set('X-Api-Key', INGEST_KEY)
        .send(body);
    const postRun = (inputHash?: string) =>
      http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send({
          ukoCode: '1027',
          periodStart: '2026-10-01',
          periodEnd: '2026-10-31',
          summaryText: 'Ringkasan LLM',
          modelVersion: 'llm-fingerprint-test',
          ...(inputHash ? { inputHash } : {}),
          clusters: [
            {
              label: 'CoF tinggi',
              recommendations: [{ title: 'Rekomendasi LLM', body: 'Detail' }],
            },
          ],
        });
    const batch = (reset: boolean, inputHash?: string) => ({
      asOf: '2026-10-31',
      reset,
      ...(inputHash ? { inputHash } : {}),
      forecasts: [
        {
          ukoCode: code,
          series: 'dpk',
          date: '2026-11-01',
          value: 105,
          lower: 100,
          upper: 110,
          model: 'naive',
        },
      ],
    });

    beforeAll(async () => {
      process.env.INGEST_API_KEY = INGEST_KEY;
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
      prisma = app.get(PrismaService);
      code = (await prisma.uko.findFirstOrThrow({ select: { code: true } }))
        .code;
      await prisma.ingestFingerprint.deleteMany();
    });

    afterAll(async () => {
      await prisma.ingestFingerprint.deleteMany();
      await prisma.forecast.deleteMany();
      await app.close();
    });

    it('requires the ingest API key', () =>
      http().get('/api/ingest/fingerprints/forecasts').expect(401));

    it('is 404 for an unknown job', () => fingerprint('ews').expect(404));

    it('is 404 until a delivery carries a hash', async () => {
      await postForecasts(batch(true)).expect(201);
      await fingerprint('forecasts').expect(404);
    });

    it('returns the hash of the last batch and forgets it on the next reset', async () => {
      await postForecasts(batch(true)).expect(201);
      await postForecasts(batch(false, HASH)).expect(201);
      const { body } = await fingerprint('forecasts').expect(200);
      expect(body).toMatchObject({ job: 'forecasts', inputHash: HASH });

      await postForecasts(batch(true)).expect(201);
      await fingerprint('forecasts').expect(404);
    });

    it('rejects a malformed hash', () =>
      postForecasts(batch(true, 'not-a-hash')).expect(400));

    it('records the hash of the run that completes an LLM delivery and forgets it on a run without one', async () => {
      await postRun().expect(201);
      await fingerprint('recommendations').expect(404);

      await postRun(HASH).expect(201);
      const { body } = await fingerprint('recommendations').expect(200);
      expect(body).toMatchObject({ job: 'recommendations', inputHash: HASH });

      await postRun().expect(201);
      await fingerprint('recommendations').expect(404);
    });

    it('rejects a run with a malformed hash and keeps the stored one', async () => {
      await postRun(OTHER_HASH).expect(201);
      await postRun('not-a-hash').expect(400);
      const { body } = await fingerprint('recommendations').expect(200);
      expect(body.inputHash).toBe(OTHER_HASH);
    });

    it('keeps the hash of each job apart', async () => {
      await postForecasts(batch(true, OTHER_HASH)).expect(201);
      await fingerprint('clusters').expect(404);
      const { body } = await fingerprint('forecasts').expect(200);
      expect(body.inputHash).toBe(OTHER_HASH);
    });
  },
);
