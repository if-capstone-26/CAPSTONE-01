import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthRequest, authUserInclude } from './auth.types.js';
import { Roles } from './roles.decorator.js';

export const USER_HEADER = 'x-user-id';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  /** Dev-only identity: loads the active user named by the X-User-Id header and enforces @Roles. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const header = request.header(USER_HEADER);
    if (!header || !/^\d+$/.test(header)) {
      throw new UnauthorizedException('Missing or invalid X-User-Id header');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(header) },
      include: authUserInclude,
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Unknown or inactive user');
    }
    request.user = user;

    const roles = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException('Your role cannot access this resource');
    }
    return true;
  }
}
