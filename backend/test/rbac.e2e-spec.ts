import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

const BUDI = 'ops.kediri.kota@example.com';
const SARI = 'ops.kediri.pare@example.com';
const AREA_KEDIRI = 'area.kediri@example.com';
const AREA_MALANG = 'area.malang@example.com';
const REGIONAL = 'regional.jatim@example.com';

describe.skipIf(!process.env.DATABASE_URL)(
  'RBAC (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    const ids: Record<string, string> = {};
    const as = (email: string) => ({ 'X-User-Id': ids[email] });
    const http = () => request(app.getHttpServer());

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      await app.init();

      const users = await app.get(PrismaService).user.findMany({
        where: {
          email: { in: [BUDI, SARI, AREA_KEDIRI, AREA_MALANG, REGIONAL] },
        },
      });
      for (const user of users) ids[user.email] = user.id.toString();
    });

    afterAll(async () => {
      await app.close();
    });

    it('rejects an unknown user', () =>
      http().get('/api/me').set('X-User-Id', '999999999').expect(401));

    it('returns the caller profile with role and jurisdiction', async () => {
      await http()
        .get('/api/me')
        .set(as(BUDI))
        .expect(200)
        .expect(({ body }) => {
          expect(body.role).toBe('operational');
          expect(body.roleLabel).toBe('Pimpinan UKO');
          expect(body.uko.code).toBe('UKO001');
          expect(body.area.code).toBe('KDR');
        });
      await http()
        .get('/api/me')
        .set(as(REGIONAL))
        .expect(200)
        .expect(({ body }) => {
          expect(body.uko).toBeNull();
          expect(body.area).toBeNull();
          expect(body.region.code).toBe('JTM');
        });
    });

    it('lets each role see its own UKO, its area, or its region', async () => {
      const codes = async (email: string) =>
        (await http().get('/api/uko').set(as(email)).expect(200)).body.map(
          (s: { code: string }) => s.code,
        );
      expect(await codes(BUDI)).toEqual(['UKO001']);
      expect(await codes(SARI)).toEqual([]);
      expect(await codes(AREA_KEDIRI)).toEqual(['UKO001']);
      expect(await codes(AREA_MALANG)).toEqual([]);
      expect(await codes(REGIONAL)).toEqual(['UKO001']);
    });

    it('serves UKO detail within jurisdiction', () =>
      http()
        .get('/api/uko/UKO001?period=mtd')
        .set(as(AREA_KEDIRI))
        .expect(200)
        .expect(({ body }) => {
          expect(body.uko.name).toBe('BRI Unit Kediri Kota');
          expect(body.period.active).toBe('mtd');
        }));

    it('forbids UKO detail outside jurisdiction', async () => {
      await http().get('/api/uko/UKO001').set(as(SARI)).expect(403);
      await http().get('/api/uko/UKO001').set(as(AREA_MALANG)).expect(403);
    });

    it('returns 404 for an unknown UKO code', () =>
      http().get('/api/uko/NOPE').set(as(REGIONAL)).expect(404));
  },
);
