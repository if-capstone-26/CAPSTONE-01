import { UserRole } from '../generated/prisma/client.js';
import { toId } from '../common/serialize.js';
import { AuthUser } from './auth.types.js';

export const ROLE_LABELS: Record<UserRole, string> = {
  operational: 'Pimpinan UKO',
  area: 'Pimpinan Area',
  regional: 'Pimpinan Regional',
};

/** Maps an authenticated user to the public profile returned by GET /me. */
export function toUserProfile(user: AuthUser) {
  return {
    id: toId(user.id),
    name: user.fullName,
    email: user.email,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role],
    uko: user.uko ? { code: user.uko.code, name: user.uko.name } : null,
    area: user.area ? { code: user.area.code, name: user.area.name } : null,
    region: { code: user.region.code, name: user.region.name },
    canSelectRecommendations: user.role === UserRole.operational,
  };
}
