import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UkoService } from './uko.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { DummyUkoRepository } from './repositories/dummy-uko.repository.js';

describe('UkoService', () => {
  let service: UkoService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        UkoService,
        { provide: UkoRepository, useClass: DummyUkoRepository },
      ],
    }).compile();

    service = moduleRef.get(UkoService);
  });

  it('lists UKO summaries', async () => {
    const result = await service.findAll();
    expect(result).toContainEqual(expect.objectContaining({ code: 'UKO001' }));
  });

  it('finds a UKO detail by code, case-insensitively', async () => {
    const result = await service.findByCode('uko001');
    expect(result.uko.code).toBe('UKO001');
    expect(result.kpis.length).toBeGreaterThan(0);
  });

  it('defaults to the "7d" period when none is given', async () => {
    const result = await service.findByCode('UKO001');
    expect(result.period.active).toBe('7d');
  });

  it('returns data for the "mtd" period', async () => {
    const result = await service.findByCode('UKO001', 'mtd');
    expect(result.period.active).toBe('mtd');
    expect(result.period.rangeLabel).toBe('1 – 8 Sep');
  });

  it('returns data for the "ytd" period', async () => {
    const result = await service.findByCode('UKO001', 'ytd');
    expect(result.period.active).toBe('ytd');
    expect(result.trends.dpk.points.length).toBe(9);
  });

  it('falls back to the default period for an unknown period id', async () => {
    const result = await service.findByCode('UKO001', 'nonexistent');
    expect(result.period.active).toBe('7d');
  });

  it('throws NotFoundException for an unknown code', async () => {
    await expect(service.findByCode('NOPE')).rejects.toThrow(NotFoundException);
  });
});
