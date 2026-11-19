import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../auth/api-key.guard.js';
import { ClusteringIngestService } from './clustering-ingest.service.js';
import { IngestClustersDto } from './dto/ingest-clusters.dto.js';

@Controller('ingest')
@UseGuards(ApiKeyGuard)
export class ClusteringIngestController {
  constructor(private readonly ingest: ClusteringIngestService) {}

  /** Accepts one anomaly clustering run from the ML job. */
  @Post('clusters')
  ingestClusters(@Body() dto: IngestClustersDto) {
    return this.ingest.ingest(dto);
  }
}
