import { Module } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard.js';
import { AuthGuard } from './auth.guard.js';
import { MeController } from './me.controller.js';

@Module({
  controllers: [MeController],
  providers: [AuthGuard, ApiKeyGuard],
  exports: [AuthGuard, ApiKeyGuard],
})
export class AuthModule {}
