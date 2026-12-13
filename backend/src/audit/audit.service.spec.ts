import { AuthUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditAction, AuditService } from './audit.service.js';

describe('AuditService', () => {
  it('stores the actor, action and target of an access', async () => {
    const create = vi.fn().mockResolvedValue({});
    const service = new AuditService({
      auditLog: { create },
    } as unknown as PrismaService);

    await service.record({ id: 3n } as AuthUser, AuditAction.ukoView, {
      type: 'uko',
      code: '1005',
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        actorId: 3n,
        action: 'uko.view',
        targetType: 'uko',
        targetCode: '1005',
      },
    });
  });

  it('propagates a storage failure so the access is not served unaudited', async () => {
    const service = new AuditService({
      auditLog: { create: vi.fn().mockRejectedValue(new Error('db down')) },
    } as unknown as PrismaService);

    await expect(
      service.record({ id: 3n } as AuthUser, AuditAction.ukoView, {
        type: 'uko',
        code: '1005',
      }),
    ).rejects.toThrow('db down');
  });
});
