import { Module } from '@nestjs/common';
import { AreaModule } from '../area/area.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UkoModule } from '../uko/uko.module.js';
import { AnomalyClustersController } from './anomaly-clusters.controller.js';
import { AnomalyClustersService } from './anomaly-clusters.service.js';
import { ClusteringIngestController } from './clustering-ingest.controller.js';
import { ClusteringIngestService } from './clustering-ingest.service.js';

@Module({
  imports: [AuthModule, AreaModule, UkoModule],
  controllers: [AnomalyClustersController, ClusteringIngestController],
  providers: [AnomalyClustersService, ClusteringIngestService],
})
export class AnomalyClustersModule {}
