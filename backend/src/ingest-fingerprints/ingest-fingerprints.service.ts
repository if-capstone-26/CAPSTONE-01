import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { FINGERPRINT_JOBS, FingerprintJob } from './fingerprints.js';

@Injectable()
export class IngestFingerprintsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the input hash of the job's last complete delivery; 404 for an unknown job or none yet. */
  async find(job: string) {
    if (!FINGERPRINT_JOBS.includes(job as FingerprintJob)) {
      throw new NotFoundException(`Unknown ingest job "${job}"`);
    }
    const row = await this.prisma.ingestFingerprint.findUnique({
      where: { job },
    });
    if (!row) {
      throw new NotFoundException(`No fingerprint for "${job}" yet`);
    }
    return {
      job: row.job,
      inputHash: row.inputHash,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
