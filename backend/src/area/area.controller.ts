import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ParseCodePipe } from '../common/parse-code.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserRole } from '../generated/prisma/client.js';
import { AreaService } from './area.service.js';

@Controller('areas')
@UseGuards(AuthGuard)
@Roles([UserRole.area, UserRole.regional])
export class AreaController {
  constructor(private readonly areaService: AreaService) {}

  /** Lists the areas within the caller's jurisdiction. */
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.areaService.findAll(user);
  }

  /** Returns the aggregated dashboard of one area within the caller's jurisdiction. */
  @Get(':code')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('code', ParseCodePipe) code: string,
  ) {
    return this.areaService.findByCode(user, code);
  }
}
