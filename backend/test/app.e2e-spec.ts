import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('ok'));
  });

  it('GET /api/uko', () => {
    return request(app.getHttpServer())
      .get('/api/uko')
      .expect(200)
      .expect(({ body }) => expect(body[0].code).toBe('UKO001'));
  });

  it('GET /api/uko/:code defaults to the "7d" period', () => {
    return request(app.getHttpServer())
      .get('/api/uko/UKO001')
      .expect(200)
      .expect(({ body }) => {
        expect(body.uko.name).toBe('BRI Unit Kediri Kota');
        expect(body.period.active).toBe('7d');
      });
  });

  it('GET /api/uko/:code?period=mtd', () => {
    return request(app.getHttpServer())
      .get('/api/uko/UKO001?period=mtd')
      .expect(200)
      .expect(({ body }) => expect(body.period.active).toBe('mtd'));
  });

  it('GET /api/uko/:code?period=ytd', () => {
    return request(app.getHttpServer())
      .get('/api/uko/UKO001?period=ytd')
      .expect(200)
      .expect(({ body }) => expect(body.period.active).toBe('ytd'));
  });

  it('GET /api/uko/:code returns 404 for unknown code', () => {
    return request(app.getHttpServer()).get('/api/uko/NOPE').expect(404);
  });
});
