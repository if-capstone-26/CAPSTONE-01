import { Module } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { LoginThrottle } from './login-throttle.js';
import { MeController } from './me.controller.js';
import { SessionService } from './session.service.js';

@Module({
  controllers: [AuthController, MeController],
  providers: [AuthGuard, ApiKeyGuard, SessionService, LoginThrottle],
  exports: [AuthGuard, ApiKeyGuard, SessionService],
})
export class AuthModule {}
