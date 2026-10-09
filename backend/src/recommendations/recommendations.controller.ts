import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '../generated/prisma/client.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ParseBigIntPipe } from '../common/parse-bigint.pipe.js';
import { CreateSelectionDto } from './dto/create-selection.dto.js';
import { RecommendationRunsService } from './recommendation-runs.service.js';
import { SelectionsService } from './selections.service.js';

@Controller('recommendations')
@UseGuards(AuthGuard)
@Roles([UserRole.operational])
export class RecommendationsController {
  constructor(
    private readonly runs: RecommendationRunsService,
    private readonly selections: SelectionsService,
  ) {}

  /** Returns the caller's latest recommendation run (404 when none exists yet). */
  @Get('current')
  current(@CurrentUser() user: AuthUser) {
    return this.runs.getCurrent(user);
  }

  /** Generates a new recommendation run from the caller's latest KPI period. */
  @Post('runs')
  generate(@CurrentUser() user: AuthUser) {
    return this.runs.generate(user);
  }

  /** Returns one of the caller's recommendation runs. */
  @Get('runs/:runId')
  findRun(
    @CurrentUser() user: AuthUser,
    @Param('runId', ParseBigIntPipe) runId: bigint,
  ) {
    return this.runs.getRun(user, runId);
  }

  /** Saves the caller's chosen items for a run (once per run, up to the max). */
  @Post('runs/:runId/selections')
  select(
    @CurrentUser() user: AuthUser,
    @Param('runId', ParseBigIntPipe) runId: bigint,
    @Body() dto: CreateSelectionDto,
  ) {
    return this.selections.select(user, runId, dto);
  }
}
