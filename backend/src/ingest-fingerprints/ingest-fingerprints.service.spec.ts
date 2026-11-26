import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { IngestFingerprintsService } from './ingest-fingerprints.service.js';

function setup(row: unknown = null) {
  const prisma = {
    ingestFingerprint: { findUnique: vi.fn().mockResolvedValue(row) },
  };
  const service = new IngestFingerprintsService(
    prisma as unknown as PrismaService,
  );
  return { service, prisma };
}

describe('IngestFingerprintsService.find', () => {
  it('returns the stored hash of a known job', async () => {
    const { service } = setup({
      job: 'forecasts',
      inputHash: 'c'.repeat(64),
      updatedAt: new Date('2026-11-26T01:00:00Z'),
    });
    await expect(service.find('forecasts')).resolves.toEqual({
      job: 'forecasts',
      inputHash: 'c'.repeat(64),
      updatedAt: '2026-11-26T01:00:00.000Z',
    });
  });

  it('is 404 before the job delivered anything', async () => {
    const { service } = setup();
    await expect(service.find('clusters')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('is 404 for an unknown job without querying', async () => {
    const { service, prisma } = setup();
    await expect(service.find('ews')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.ingestFingerprint.findUnique).not.toHaveBeenCalled();
  });
});
