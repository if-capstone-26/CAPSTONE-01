import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EwsModule } from '../ews/ews.module.js';
import { ForecastsModule } from '../forecasts/forecasts.module.js';
import { UkoController } from './uko.controller.js';
import { UkoService } from './uko.service.js';
import { UkoAccessService } from './uko-access.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { CsvUkoRepository } from './repositories/csv-uko.repository.js';

@Module({
  imports: [AuditModule, AuthModule, EwsModule, ForecastsModule],
  controllers: [UkoController],
  providers: [
    UkoService,
    UkoAccessService,
    { provide: UkoRepository, useClass: CsvUkoRepository },
  ],
  // UkoRepository is shared with the health check, so it reports the same cached CSV data the dashboard serves.
  exports: [UkoService, UkoAccessService, UkoRepository],
})
export class UkoModule {}
