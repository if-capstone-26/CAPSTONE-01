import { Injectable } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const AuditAction = {
  ukoView: 'uko.view',
  reportDownload: 'report.download',
} as const;
export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export type AuditTarget = { type: 'uko' | 'area' | 'region'; code: string };

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Writes one audit record for an access by the given user; the request fails if it cannot be stored. */
  async record(
    actor: AuthUser,
    action: AuditAction,
    target: AuditTarget,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action,
        targetType: target.type,
        targetCode: target.code,
      },
    });
  }
}
