import { UserRole } from '../generated/prisma/client.js';
import { AuthUser } from './auth.types.js';
import { areaJurisdiction, ukoJurisdiction } from './jurisdiction.js';

function userOf(role: UserRole, areaId: bigint | null = 11n): AuthUser {
  return { role, ukoId: 101n, areaId, regionId: 1n } as AuthUser;
}

describe('areaJurisdiction', () => {
  it('limits an Area Head to their own area', () => {
    expect(areaJurisdiction(userOf(UserRole.area))).toEqual({ id: 11n });
  });

  it('matches nothing for an Area Head without an area', () => {
    expect(areaJurisdiction(userOf(UserRole.area, null))).toEqual({ id: -1n });
  });

  it('lets a Regional Head see every area in the region', () => {
    expect(areaJurisdiction(userOf(UserRole.regional))).toEqual({
      regionId: 1n,
    });
  });

  it('gives a UKO Head no area', () => {
    expect(areaJurisdiction(userOf(UserRole.operational))).toEqual({
      id: -1n,
    });
  });
});

describe('ukoJurisdiction', () => {
  it('limits an Area Head to the UKOs of their area', () => {
    expect(ukoJurisdiction(userOf(UserRole.area))).toEqual({ areaId: 11n });
  });
});
