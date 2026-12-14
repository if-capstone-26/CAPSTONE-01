import { Module } from '@nestjs/common';
import { UkoModule } from '../uko/uko.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [UkoModule],
  controllers: [HealthController],
})
export class HealthModule {}
