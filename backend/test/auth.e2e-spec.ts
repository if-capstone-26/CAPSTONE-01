import 'dotenv/config';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { SEED_PASSWORD, SEED_USERS } from './support/seed-users.js';

const PASSWORD = SEED_PASSWORD;
const AREA_MEDAN1 = SEED_USERS.areaMedan1;
const AREA_MEDAN2 = SEED_USERS.areaMedan2;
const BUDI = SEED_USERS.budi;

describe.skipIf(!process.env.DATABASE_URL)(
  'Auth (e2e, requires a seeded database)',
  () => {
    let app: INestApplication;
    const http = () => request(app.getHttpServer());
    const login = (email: string, password = PASSWORD) =>
      http().post('/api/auth/login').send({ email, password });
    const tokenFor = async (email: string) =>
      (await login(email).expect(200)).body.token as string;
    const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

    beforeAll(async () => {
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

    it('logs in with the seed password and returns token and profile', async () => {
      const { body } = await login(`  ${AREA_MEDAN1.toUpperCase()} `).expect(
        200,
      );
      expect(typeof body.token).toBe('string');
      expect(body.user.email).toBe(AREA_MEDAN1);
      expect(body.user.role).toBe('area');
      expect(body.user).not.toHaveProperty('passwordHash');
    });

    it('rejects a wrong password and an unknown email with the same 401', async () => {
      const wrong = await login(BUDI, 'wrong-password').expect(401);
      const unknown = await login('nobody@example.com').expect(401);
      expect(wrong.body.message).toBe(unknown.body.message);
    });

    it('rejects an incomplete body with 400', () =>
      http().post('/api/auth/login').send({ email: BUDI }).expect(400));

    it('authenticates GET /me with the bearer token', async () => {
      const token = await tokenFor(BUDI);
      await http()
        .get('/api/me')
        .set(bearer(token))
        .expect(200)
        .expect(({ body }) => expect(body.email).toBe(BUDI));
    });

    it('keeps area A out of area B when logged in by token', async () => {
      const medan1 = await tokenFor(AREA_MEDAN1);
      const medan2 = await tokenFor(AREA_MEDAN2);
      await http().get('/api/areas/MEDAN-1').set(bearer(medan1)).expect(200);
      await http().get('/api/areas/MEDAN-2').set(bearer(medan1)).expect(403);
      await http().get('/api/areas/MEDAN-2').set(bearer(medan2)).expect(200);
      await http().get('/api/areas/MEDAN-1').set(bearer(medan2)).expect(403);
    });

    it('rejects an invalid token with 401', () =>
      http().get('/api/me').set(bearer('not-a-real-token')).expect(401));

    it('revokes the token on logout', async () => {
      const token = await tokenFor(BUDI);
      await http().post('/api/auth/logout').set(bearer(token)).expect(204);
      await http().get('/api/me').set(bearer(token)).expect(401);
    });
  },
);
