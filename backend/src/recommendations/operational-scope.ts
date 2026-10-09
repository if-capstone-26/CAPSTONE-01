import { ForbiddenException } from '@nestjs/common';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { AuthUser } from '../auth/auth.types.js';

export interface OperationalScope {
  id: bigint;
  areaId: bigint;
  regionId: bigint;
}

/** Narrows a user to the ids an operational (UKO) user is guaranteed to have. */
export function toOperationalScope(user: {
  id: bigint;
  role: UserRole;
  areaId: bigint | null;
  regionId: bigint;
}): OperationalScope {
  if (user.role !== UserRole.operational || user.areaId == null) {
    throw new ForbiddenException('Only UKO users can use recommendations');
  }
  return { id: user.id, areaId: user.areaId, regionId: user.regionId };
}

/** Restricts selection history to the caller's jurisdiction: own (UKO), area, or region. */
export function selectionJurisdiction(
  user: AuthUser,
): Prisma.RecommendationSelectionWhereInput {
  switch (user.role) {
    case UserRole.operational:
      return { userId: user.id };
    case UserRole.area:
      return { areaId: user.areaId! };
    case UserRole.regional:
      return { regionId: user.regionId };
  }
}
