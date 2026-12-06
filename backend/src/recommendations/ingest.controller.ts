import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { IngestRunDto } from './dto/ingest-run.dto.js';
import { IngestService } from './ingest.service.js';

@Controller('ingest')
@UseGuards(ApiKeyGuard)
export class IngestController {
  constructor(private readonly ingest: IngestService) {}

  /** Accepts a summary/cluster/recommendation run from the ML service. */
  @Post('runs')
  ingestRun(@Body() dto: IngestRunDto) {
    return this.ingest.ingestRun(dto);
  }

  /** Tells the ML job each UKO's current run signature, so it regenerates only UKO whose checks changed. */
  @Get('runs/signatures')
  signatures() {
    return this.ingest.currentSignatures();
  }
}
