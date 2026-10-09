import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthUser } from '../auth/auth.types.js';
import { ukoJurisdiction } from '../auth/jurisdiction.js';

@Injectable()
export class UkoAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the codes of every UKO the user may see. */
  async accessibleCodes(user: AuthUser): Promise<Set<string>> {
    const ukos = await this.prisma.uko.findMany({
      where: ukoJurisdiction(user),
      select: { code: true },
    });
    return new Set(ukos.map((uko) => uko.code));
  }

  /** Throws 404 for an unknown UKO code and 403 for one outside the user's jurisdiction. */
  async assertCanAccess(user: AuthUser, code: string): Promise<void> {
    const uko = await this.prisma.uko.findUnique({
      where: { code: code.toUpperCase() },
      select: { id: true },
    });
    if (!uko) {
      throw new NotFoundException(`UKO with code "${code}" not found`);
    }
    const allowed = await this.prisma.uko.count({
      where: { AND: [{ id: uko.id }, ukoJurisdiction(user)] },
    });
    if (!allowed) {
      throw new ForbiddenException('This UKO is outside your jurisdiction');
    }
  }
}
