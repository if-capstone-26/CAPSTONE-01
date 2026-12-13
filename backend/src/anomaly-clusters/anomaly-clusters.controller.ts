import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { ParseCodePipe } from '../common/parse-code.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { UserRole } from '../generated/prisma/client.js';
import { AnomalyClustersService } from './anomaly-clusters.service.js';

@Controller()
@UseGuards(AuthGuard)
export class AnomalyClustersController {
  constructor(private readonly clusters: AnomalyClustersService) {}

  /** Aggregates the latest clustering run over the caller's jurisdiction. */
  @Get('anomaly-clusters')
  @Roles([UserRole.area, UserRole.regional])
  summary(@CurrentUser() user: AuthUser) {
    return this.clusters.summary(user);
  }

  /** Lists the members of one cluster within the caller's jurisdiction. */
  @Get('anomaly-clusters/:id')
  @Roles([UserRole.area, UserRole.regional])
  cluster(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.clusters.cluster(user, id);
  }

  /** Groups the UKOs of one area by cluster. */
  @Get('areas/:code/anomaly-clusters')
  @Roles([UserRole.area, UserRole.regional])
  area(
    @CurrentUser() user: AuthUser,
    @Param('code', ParseCodePipe) code: string,
  ) {
    return this.clusters.forArea(user, code);
  }

  /** Returns the cluster and anomalies of one UKO. */
  @Get('uko/:code/cluster')
  uko(
    @CurrentUser() user: AuthUser,
    @Param('code', ParseCodePipe) code: string,
  ) {
    return this.clusters.forUko(user, code);
  }
}
