import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from '../auth/auth.types.js';
import { areaJurisdiction } from '../auth/jurisdiction.js';
import { PrismaService } from '../prisma/prisma.service.js';

const areaSelect = {
  id: true,
  code: true,
  name: true,
  region: { select: { code: true, name: true } },
} as const;

export interface AccessibleArea {
  id: bigint;
  code: string;
  name: string;
  region: { code: string; name: string };
}

@Injectable()
export class AreaAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lists the areas the user may see, ordered by code. */
  accessibleAreas(user: AuthUser): Promise<AccessibleArea[]> {
    return this.prisma.area.findMany({
      where: areaJurisdiction(user),
      select: areaSelect,
      orderBy: { code: 'asc' },
    });
  }

  /** Returns an area by code; 404 when unknown, 403 when outside the user's jurisdiction. */
  async assertCanAccess(user: AuthUser, code: string): Promise<AccessibleArea> {
    const area = await this.prisma.area.findUnique({
      where: { code: code.toUpperCase() },
      select: areaSelect,
    });
    if (!area) throw new NotFoundException(`Area "${code}" not found`);
    const allowed = await this.prisma.area.count({
      where: { AND: [{ id: area.id }, areaJurisdiction(user)] },
    });
    if (!allowed) {
      throw new ForbiddenException('This area is outside your jurisdiction');
    }
    return area;
  }

  /** Lists the UKO codes that belong to an area. */
  async ukoCodes(areaId: bigint): Promise<string[]> {
    const ukos = await this.prisma.uko.findMany({
      where: { areaId },
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    return ukos.map((uko) => uko.code);
  }
}
