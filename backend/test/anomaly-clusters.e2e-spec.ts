import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { SEED_USERS } from './support/seed-users.js';

const INGEST_KEY = 'test-ingest-key';
const METRICS = ['cir', 'dpk'];

const BUDI = SEED_USERS.budi;
const AREA_MEDAN1 = SEED_USERS.areaMedan1;
const REGIONAL = SEED_USERS.regional;

/** Builds a two-cluster run that puts every UKO with an odd code in the anomaly cluster. */
function runPayload(codes: string[]) {
  return {
    modelVersion: 'e2e-test',
    asOf: '2026-10-31',
    k: 2,
    metrics: METRICS,
    clusters: [
      {
        id: 0,
        label: 'Normal',
        urgency: 'info',
        anomalies: [],
        centroid: { cir: 0.1, dpk: 0.1 },
        median: { cir: 0.5, dpk: null },
      },
      {
        id: 1,
        label: 'CIR tinggi',
        urgency: 'critical',
        anomalies: ['cir'],
        centroid: { cir: 3, dpk: 0 },
        median: { cir: 0.9, dpk: 0.01 },
      },
    ],
    assignments: codes.map((code) => {
      const anomalous = Number(code) % 2 === 1;
      return {
        ukoCode: code,
        clusterId: anomalous ? 1 : 0,
        officeType: 'CABANG',
        urgency: anomalous ? 'critical' : 'info',
        anomalies: anomalous ? ['cir'] : [],
        distance: 0.5,
        values: { cir: anomalous ? 0.9 : 0.5, dpk: null },
        scores: { cir: anomalous ? 3 : 0, dpk: 0 },
      };
    }),
  };
}

describe.skipIf(!process.env.DATABASE_URL)(
  'Anomaly clusters (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let codes: string[] = [];
    const runIds: bigint[] = [];
    const ids: Record<string, string> = {};
    const as = (email: string) => ({ 'X-User-Id': ids[email] });
    const http = () => request(app.getHttpServer());
    const ingest = (body: object) =>
      http()
        .post('/api/ingest/clusters')
        .set('X-Api-Key', INGEST_KEY)
        .send(body);

    beforeAll(async () => {
      process.env.INGEST_API_KEY = INGEST_KEY;
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();
      prisma = app.get(PrismaService);

      const users = await prisma.user.findMany({
        where: { email: { in: [BUDI, AREA_MEDAN1, REGIONAL] } },
      });
      for (const user of users) ids[user.email] = user.id.toString();
      codes = (await prisma.uko.findMany({ select: { code: true } })).map(
        (uko) => uko.code,
      );

      const { body } = await ingest(runPayload(codes)).expect(201);
      expect(body.stored).toBe(codes.length);
      runIds.push(BigInt(body.runId));
    });

    afterAll(async () => {
      await prisma.clusteringRun.deleteMany({ where: { id: { in: runIds } } });
      await app.close();
    });

    describe('POST /api/ingest/clusters', () => {
      it('requires the ingest API key', () =>
        http()
          .post('/api/ingest/clusters')
          .send(runPayload(codes))
          .expect(401));

      it('rejects unknown UKO codes', () =>
        ingest(runPayload(['999999'])).expect(400));

      it('rejects assignments to clusters the run does not define', () => {
        const payload = runPayload(codes.slice(0, 1));
        payload.assignments[0].clusterId = 9;
        return ingest(payload).expect(400);
      });

      it('rejects unknown fields', () =>
        ingest({ ...runPayload(codes.slice(0, 1)), extra: true }).expect(400));
    });

    describe('GET /api/anomaly-clusters', () => {
      it('aggregates only the UKOs in the caller jurisdiction', async () => {
        const total = async (email: string) =>
          (await http().get('/api/anomaly-clusters').set(as(email)).expect(200))
            .body;
        const area = await total(AREA_MEDAN1);
        expect(area.run.modelVersion).toBe('e2e-test');
        expect(area.totalUko).toBe(16);
        expect(area.clusters).toHaveLength(2);
        expect(
          area.clusters.reduce(
            (sum: number, c: { ukoCount: number }) => sum + c.ukoCount,
            0,
          ),
        ).toBe(16);
        expect(area.clusters[1].byArea).toEqual([
          expect.objectContaining({ key: 'MEDAN-1' }),
        ]);
        expect((await total(REGIONAL)).totalUko).toBe(64);
      });

      it('is closed to operational users', () =>
        http().get('/api/anomaly-clusters').set(as(BUDI)).expect(403));
    });

    describe('GET /api/anomaly-clusters/:id', () => {
      it('lists the cluster members within the jurisdiction', async () => {
        const { body } = await http()
          .get('/api/anomaly-clusters/1')
          .set(as(AREA_MEDAN1))
          .expect(200);
        expect(body.cluster.label).toBe('CIR tinggi');
        expect(body.members.length).toBe(body.ukoCount);
        for (const member of body.members) {
          expect(member.area.code).toBe('MEDAN-1');
          expect(member.clusterId).toBe(1);
        }
      });

      it('returns 404 for a cluster the run does not have', () =>
        http().get('/api/anomaly-clusters/42').set(as(REGIONAL)).expect(404));

      it('returns 400 for a non-numeric id', () =>
        http().get('/api/anomaly-clusters/abc').set(as(REGIONAL)).expect(400));
    });

    describe('GET /api/areas/:code/anomaly-clusters', () => {
      it('groups the area UKOs by cluster', async () => {
        const { body } = await http()
          .get('/api/areas/MEDAN-2/anomaly-clusters')
          .set(as(REGIONAL))
          .expect(200);
        expect(body.area.code).toBe('MEDAN-2');
        expect(body.totalUko).toBe(16);
        expect(body.clusters[1].ukos.length).toBe(body.clusters[1].ukoCount);
      });

      it('rejects an area outside the jurisdiction', () =>
        http()
          .get('/api/areas/MEDAN-2/anomaly-clusters')
          .set(as(AREA_MEDAN1))
          .expect(403));

      it('returns 404 for an unknown area', () =>
        http()
          .get('/api/areas/NOWHERE/anomaly-clusters')
          .set(as(REGIONAL))
          .expect(404));
    });

    describe('GET /api/uko/:code/cluster', () => {
      it('returns the caller UKO cluster', async () => {
        const { body } = await http()
          .get('/api/uko/1005/cluster')
          .set(as(BUDI))
          .expect(200);
        expect(body.uko.code).toBe('1005');
        expect(body.cluster).toEqual({
          id: 1,
          label: 'CIR tinggi',
          urgency: 'critical',
          anomalies: ['cir'],
        });
        expect(body.values).toEqual({ cir: 0.9, dpk: null });
      });

      it('rejects a UKO outside the jurisdiction', () =>
        http().get('/api/uko/1007/cluster').set(as(BUDI)).expect(403));

      it('returns 404 for an unknown UKO', () =>
        http().get('/api/uko/999999/cluster').set(as(REGIONAL)).expect(404));
    });
  },
);
