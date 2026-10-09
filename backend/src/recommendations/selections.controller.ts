import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { SelectionQueryDto } from './dto/selection-query.dto.js';
import { SelectionsService } from './selections.service.js';

@Controller('selections')
@UseGuards(AuthGuard)
export class SelectionsController {
  constructor(private readonly selections: SelectionsService) {}

  /** Lists recommendation selections within the caller's jurisdiction. */
  @Get()
  history(@CurrentUser() user: AuthUser, @Query() query: SelectionQueryDto) {
    return this.selections.history(user, query);
  }

  /** Summarizes the most-chosen recommendations within the caller's jurisdiction. */
  @Get('stats')
  stats(@CurrentUser() user: AuthUser, @Query() query: SelectionQueryDto) {
    return this.selections.stats(user, query);
  }
}
