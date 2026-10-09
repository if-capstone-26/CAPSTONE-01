import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { UkoService } from './uko.service.js';

@Controller('uko')
@UseGuards(AuthGuard)
export class UkoController {
  constructor(private readonly ukoService: UkoService) {}

  /** Lists the UKO units within the caller's jurisdiction as summaries. */
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.ukoService.findAll(user);
  }

  /** Returns the full dashboard detail for one UKO unit and period (defaults to the UKO's default period). */
  @Get(':code')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Query('period') period?: string,
  ) {
    return this.ukoService.findByCode(user, code, period);
  }
}
