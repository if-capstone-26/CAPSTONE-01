import { Module } from '@nestjs/common';
import { UkoController } from './uko.controller.js';
import { UkoService } from './uko.service.js';
import { UkoRepository } from './repositories/uko.repository.js';
import { DummyUkoRepository } from './repositories/dummy-uko.repository.js';

@Module({
  controllers: [UkoController],
  providers: [
    UkoService,
    { provide: UkoRepository, useClass: DummyUkoRepository },
  ],
})
export class UkoModule {}
