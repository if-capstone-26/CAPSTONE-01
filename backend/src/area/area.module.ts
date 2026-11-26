import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UkoModule } from '../uko/uko.module.js';
import { AreaAccessService } from './area-access.service.js';
import { AreaController } from './area.controller.js';
import { AreaService } from './area.service.js';
import { RkapService } from './rkap.js';

@Module({
  imports: [AuthModule, UkoModule],
  controllers: [AreaController],
  providers: [AreaService, AreaAccessService, RkapService],
  exports: [AreaAccessService],
})
export class AreaModule {}
