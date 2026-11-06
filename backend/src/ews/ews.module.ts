import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EwsController } from './ews.controller.js';
import { EwsService } from './ews.service.js';

@Module({
  imports: [AuthModule],
  controllers: [EwsController],
  providers: [EwsService],
  exports: [EwsService],
})
export class EwsModule {}
