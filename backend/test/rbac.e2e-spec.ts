import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { SEED_USERS } from './support/seed-users.js';

const BUDI = SEED_USERS.budi;
const SARI = SEED_USERS.sari;
const AREA_MEDAN1 = SEED_USERS.areaMedan1;
const AREA_MEDAN2 = SEED_USERS.areaMedan2;
const REGIONAL = SEED_USERS.regional;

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
          email: { in: [BUDI, SARI, AREA_MEDAN1, AREA_MEDAN2, REGIONAL] },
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
          expect(body.uko.code).toBe('1005');
          expect(body.area.code).toBe('MEDAN-1');
        });
      await http()
        .get('/api/me')
        .set(as(REGIONAL))
        .expect(200)
        .expect(({ body }) => {
          expect(body.uko).toBeNull();
          expect(body.area).toBeNull();
          expect(body.region.code).toBe('REGION-1');
        });
    });

    it('lets each role see its own UKO, its area, or its region', async () => {
      const codes = async (email: string) =>
        (await http().get('/api/uko').set(as(email)).expect(200)).body.map(
          (s: { code: string }) => s.code,
        );
      expect(await codes(BUDI)).toEqual(['1005']);
      expect(await codes(SARI)).toEqual(['1007']);
      expect(await codes(AREA_MEDAN1)).toHaveLength(16);
      expect(await codes(AREA_MEDAN2)).toHaveLength(16);
      expect(await codes(REGIONAL)).toHaveLength(64);
    });

    it('serves UKO detail within jurisdiction', () =>
      http()
        .get('/api/uko/1005?period=mtd')
        .set(as(AREA_MEDAN1))
        .expect(200)
        .expect(({ body }) => {
          expect(body.uko.name).toBe('UNIT Medan 1 1 2');
          expect(body.period.active).toBe('mtd');
        }));

    it('forbids UKO detail outside jurisdiction', async () => {
      await http().get('/api/uko/1005').set(as(SARI)).expect(403);
      await http().get('/api/uko/1005').set(as(AREA_MEDAN2)).expect(403);
    });

    it('returns 404 for an unknown UKO code', () =>
      http().get('/api/uko/NOPE').set(as(REGIONAL)).expect(404));

    it('lists only the areas within each head jurisdiction', async () => {
      const areaCodes = async (email: string) =>
        (await http().get('/api/areas').set(as(email)).expect(200)).body.map(
          (a: { code: string }) => a.code,
        );
      expect(await areaCodes(AREA_MEDAN1)).toEqual(['MEDAN-1']);
      expect(await areaCodes(AREA_MEDAN2)).toEqual(['MEDAN-2']);
      expect(await areaCodes(REGIONAL)).toEqual(
        expect.arrayContaining(['MEDAN-1', 'MEDAN-2']),
      );
    });

    it('serves the aggregated dashboard of the own area', () =>
      http()
        .get('/api/areas/medan-1')
        .set(as(AREA_MEDAN1))
        .expect(200)
        .expect(({ body }) => {
          expect(body.area.code).toBe('MEDAN-1');
          expect(body.units).toHaveLength(16);
          expect(body.totals.unitCount).toBe(16);
          expect(body.totals.loanUnitCount).toBeGreaterThan(0);
        }));

    it('forbids an Area Head from opening another area', async () => {
      await http().get('/api/areas/MEDAN-2').set(as(AREA_MEDAN1)).expect(403);
      await http().get('/api/areas/MEDAN-1').set(as(AREA_MEDAN2)).expect(403);
    });

    it('lets a Regional Head open any area in the region', () =>
      http().get('/api/areas/MEDAN-2').set(as(REGIONAL)).expect(200));

    it('forbids UKO Heads from area endpoints', async () => {
      await http().get('/api/areas').set(as(BUDI)).expect(403);
      await http().get('/api/areas/MEDAN-1').set(as(BUDI)).expect(403);
    });

    it('returns 404 for an unknown area code', () =>
      http().get('/api/areas/NOPE').set(as(REGIONAL)).expect(404));
  },
);
