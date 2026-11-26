import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { IngestFingerprintsService } from './ingest-fingerprints.service.js';

@Controller('ingest/fingerprints')
@UseGuards(ApiKeyGuard)
export class IngestFingerprintsController {
  constructor(private readonly fingerprints: IngestFingerprintsService) {}

  /** Tells an ML job which inputs staging already holds, so it can skip an unchanged rerun. */
  @Get(':job')
  find(@Param('job') job: string) {
    return this.fingerprints.find(job);
  }
}
