import { Module } from '@nestjs/common';
import { AuthGuard } from './auth.guard.js';
import { MeController } from './me.controller.js';

@Module({
  controllers: [MeController],
  providers: [AuthGuard],
  exports: [AuthGuard],
})
export class AuthModule {}
