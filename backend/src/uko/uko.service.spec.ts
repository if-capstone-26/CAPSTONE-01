import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthUser } from '../auth/auth.types.js';
import { UkoService } from './uko.service.js';
import { UkoAccessService } from './uko-access.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { DummyUkoRepository } from './repositories/dummy-uko.repository.js';

const KNOWN_CODES = new Set(['UKO001', 'UKO002']);
const ALLOWED_CODES = new Set(['UKO001']);

const fakeAccess = {
  accessibleCodes: async () => ALLOWED_CODES,
  assertCanAccess: async (_user: AuthUser, code: string) => {
    const target = code.toUpperCase();
    if (!KNOWN_CODES.has(target)) throw new NotFoundException();
    if (!ALLOWED_CODES.has(target)) throw new ForbiddenException();
  },
};

describe('UkoService', () => {
  let service: UkoService;
  const user = {} as AuthUser;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        UkoService,
        { provide: UkoRepository, useClass: DummyUkoRepository },
        { provide: UkoAccessService, useValue: fakeAccess },
      ],
    }).compile();

    service = moduleRef.get(UkoService);
  });

  it('lists only UKO summaries within the jurisdiction', async () => {
    const result = await service.findAll(user);
    expect(result.map((s) => s.code)).toEqual(['UKO001']);
  });

  it('finds a UKO detail by code, case-insensitively', async () => {
    const result = await service.findByCode(user, 'uko001');
    expect(result.uko.code).toBe('UKO001');
    expect(result.kpis.length).toBeGreaterThan(0);
  });

  it('defaults to the "7d" period when none is given', async () => {
    const result = await service.findByCode(user, 'UKO001');
    expect(result.period.active).toBe('7d');
  });

  it('returns data for the "mtd" period', async () => {
    const result = await service.findByCode(user, 'UKO001', 'mtd');
    expect(result.period.active).toBe('mtd');
    expect(result.period.rangeLabel).toBe('1 – 8 Sep');
  });

  it('returns data for the "ytd" period', async () => {
    const result = await service.findByCode(user, 'UKO001', 'ytd');
    expect(result.period.active).toBe('ytd');
    expect(result.trends.dpk.points.length).toBe(9);
  });

  it('falls back to the default period for an unknown period id', async () => {
    const result = await service.findByCode(user, 'UKO001', 'nonexistent');
    expect(result.period.active).toBe('7d');
  });

  it('throws ForbiddenException outside the jurisdiction', async () => {
    await expect(service.findByCode(user, 'UKO002')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws NotFoundException for an unknown code', async () => {
    await expect(service.findByCode(user, 'NOPE')).rejects.toThrow(
      NotFoundException,
    );
  });
});
