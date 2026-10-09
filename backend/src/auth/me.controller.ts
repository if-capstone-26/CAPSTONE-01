import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard.js';
import type { AuthUser } from './auth.types.js';
import { CurrentUser } from './current-user.decorator.js';
import { toUserProfile } from './user-profile.js';

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  /** Returns the calling user's profile, role, and jurisdiction. */
  @Get()
  me(@CurrentUser() user: AuthUser) {
    return toUserProfile(user);
  }
}
