import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './health/health.module.js';
import { UkoModule } from './uko/uko.module.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), HealthModule, UkoModule],
})
export class AppModule {}
