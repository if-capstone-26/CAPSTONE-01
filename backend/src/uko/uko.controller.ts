import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ParseCodePipe } from '../common/parse-code.pipe.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { UkoService } from './uko.service.js';
import type { UkoDetail } from './uko.types.js';

@Controller('uko')
@UseGuards(AuthGuard)
export class UkoController {
  constructor(
    private readonly ukoService: UkoService,
    private readonly audit: AuditService,
  ) {}

  /** Lists the UKO units within the caller's jurisdiction as summaries. */
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.ukoService.findAll(user);
  }

  /** Returns the full dashboard detail for one UKO unit and period, and records the drill-down in the audit log. */
  @Get(':code')
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('code', ParseCodePipe) code: string,
    @Query('period') period?: string,
  ): Promise<UkoDetail> {
    const detail = await this.ukoService.findByCode(user, code, period);
    await this.audit.record(user, AuditAction.ukoView, {
      type: 'uko',
      code: detail.uko.code,
    });
    return detail;
  }
}
