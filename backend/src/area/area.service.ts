import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types.js';
import { UkoService } from '../uko/uko.service.js';
import { UkoDetail } from '../uko/uko.types.js';
import { AreaAccessService } from './area-access.service.js';
import { toAreaDashboard } from './area-dashboard.js';
import { AreaDashboard, AreaSummary } from './area.types.js';
import { RkapService } from './rkap.js';

const SUMMARY_PERIOD = 'dtd';

@Injectable()
export class AreaService {
  constructor(
    private readonly areaAccess: AreaAccessService,
    private readonly ukoService: UkoService,
    private readonly rkap: RkapService,
  ) {}

  /** Lists the areas within the user's jurisdiction. */
  async findAll(user: AuthUser): Promise<AreaSummary[]> {
    const areas = await this.areaAccess.accessibleAreas(user);
    return areas.map(({ code, name, region }) => ({ code, name, region }));
  }

  /** Returns the aggregated dashboard of one area; 403 outside the user's jurisdiction. */
  async findByCode(user: AuthUser, code: string): Promise<AreaDashboard> {
    const { id, ...area } = await this.areaAccess.assertCanAccess(user, code);
    const codes = await this.areaAccess.ukoCodes(id);
    const details = await Promise.all(
      codes.map((ukoCode) => this.unitDetail(user, ukoCode)),
    );
    return toAreaDashboard(
      area,
      details.filter((detail): detail is UkoDetail => detail !== null),
      this.rkap.planFor(area.name),
    );
  }

  /** Loads one unit through the UKO access rules; units without ml/data figures are skipped. */
  private async unitDetail(
    user: AuthUser,
    code: string,
  ): Promise<UkoDetail | null> {
    try {
      return await this.ukoService.findByCode(user, code, SUMMARY_PERIOD);
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }
}
