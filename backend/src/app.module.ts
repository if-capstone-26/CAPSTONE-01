import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { AnomalyClustersModule } from './anomaly-clusters/anomaly-clusters.module.js';
import { AreaModule } from './area/area.module.js';
import { ForecastsModule } from './forecasts/forecasts.module.js';
import { IngestFingerprintsModule } from './ingest-fingerprints/ingest-fingerprints.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RecommendationsModule } from './recommendations/recommendations.module.js';
import { UkoModule } from './uko/uko.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    HealthModule,
    UkoModule,
    AreaModule,
    RecommendationsModule,
    AnomalyClustersModule,
    ForecastsModule,
    IngestFingerprintsModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
