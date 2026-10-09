import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UkoController } from './uko.controller.js';
import { UkoService } from './uko.service.js';
import { UkoAccessService } from './uko-access.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { DummyUkoRepository } from './repositories/dummy-uko.repository.js';

@Module({
  imports: [AuthModule],
  controllers: [UkoController],
  providers: [
    UkoService,
    UkoAccessService,
    { provide: UkoRepository, useClass: DummyUkoRepository },
  ],
})
export class UkoModule {}
