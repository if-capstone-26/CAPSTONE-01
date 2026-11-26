import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { IngestFingerprintsController } from './ingest-fingerprints.controller.js';
import { IngestFingerprintsService } from './ingest-fingerprints.service.js';

@Module({
  imports: [AuthModule],
  controllers: [IngestFingerprintsController],
  providers: [IngestFingerprintsService],
})
export class IngestFingerprintsModule {}
