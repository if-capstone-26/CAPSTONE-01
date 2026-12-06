import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';

const INGEST_KEY = 'test-ingest-key';
const SIGNATURE = 'f'.repeat(64);
const UKO = '1027';

describe.skipIf(!process.env.DATABASE_URL)(
  'Run signatures (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    const http = () => request(app.getHttpServer());
    const signatures = () =>
      http().get('/api/ingest/runs/signatures').set('X-Api-Key', INGEST_KEY);
    const current = async (code: string) =>
      (await signatures().expect(200)).body.find(
        (row: { ukoCode: string }) => row.ukoCode === code,
      );
    const postRun = (extra: object) =>
      http()
        .post('/api/ingest/runs')
        .set('X-Api-Key', INGEST_KEY)
        .send({
          ukoCode: UKO,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-05',
          summaryText: 'Ringkasan',
          modelVersion: 'llm-e2e',
          clusters: [
            { label: 'Klaster', recommendations: [{ title: 'T', body: 'B' }] },
          ],
          ...extra,
        });

    beforeAll(async () => {
      process.env.INGEST_API_KEY = INGEST_KEY;
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('needs the ingest API key', () =>
      http().get('/api/ingest/runs/signatures').expect(401));

    it('rejects a signature that is not a sha256 hex', () =>
      postRun({ inputSignature: 'not-a-hash' }).expect(400));

    it('returns the signature of the run just ingested', async () => {
      await postRun({ inputSignature: SIGNATURE }).expect(201);
      expect(await current(UKO)).toEqual({
        ukoCode: UKO,
        inputSignature: SIGNATURE,
        periodEnd: '2026-12-05',
      });
    });

    it('forgets the signature once a newer run carries none, so that UKO runs again', async () => {
      await postRun({ inputSignature: SIGNATURE }).expect(201);
      await postRun({ periodEnd: '2026-12-06' }).expect(201);
      expect(await current(UKO)).toEqual({
        ukoCode: UKO,
        inputSignature: null,
        periodEnd: '2026-12-06',
      });
    });
  },
);
