import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { IngestController } from './ingest.controller.js';
import { IngestService } from './ingest.service.js';
import { RecommendationRunsService } from './recommendation-runs.service.js';
import { RecommendationsController } from './recommendations.controller.js';
import { RunWriterService } from './run-writer.service.js';
import { SelectionsController } from './selections.controller.js';
import { SelectionsService } from './selections.service.js';

@Module({
  imports: [AuthModule],
  controllers: [
    RecommendationsController,
    SelectionsController,
    IngestController,
  ],
  providers: [
    RunWriterService,
    RecommendationRunsService,
    SelectionsService,
    IngestService,
  ],
})
export class RecommendationsModule {}
