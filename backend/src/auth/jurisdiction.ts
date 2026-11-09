import { Prisma, UserRole } from '../generated/prisma/client.js';
import { AuthUser } from './auth.types.js';

/** Restricts areas to the caller's jurisdiction: own area (area), areas in the region (regional), none (operational). */
export function areaJurisdiction(user: AuthUser): Prisma.AreaWhereInput {
  switch (user.role) {
    case UserRole.operational:
      return { id: -1n };
    case UserRole.area:
      return { id: user.areaId ?? -1n };
    case UserRole.regional:
      return { regionId: user.regionId };
  }
}

/** Restricts UKOs to the caller's jurisdiction: own UKO (operational), area (area), or region (regional). */
export function ukoJurisdiction(user: AuthUser): Prisma.UkoWhereInput {
  switch (user.role) {
    case UserRole.operational:
      return { id: user.ukoId ?? -1n };
    case UserRole.area:
      return { areaId: user.areaId ?? -1n };
    case UserRole.regional:
      return { regionId: user.regionId };
  }
}
