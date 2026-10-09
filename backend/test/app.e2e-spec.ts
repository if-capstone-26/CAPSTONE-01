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

  it('GET /api/uko requires the X-User-Id header', () => {
    return request(app.getHttpServer()).get('/api/uko').expect(401);
  });

  it('GET /api/uko/:code rejects a malformed X-User-Id header', () => {
    return request(app.getHttpServer())
      .get('/api/uko/UKO001')
      .set('X-User-Id', 'abc')
      .expect(401);
  });
});
