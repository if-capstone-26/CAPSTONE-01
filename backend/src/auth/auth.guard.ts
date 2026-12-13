import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { parseInt64Id } from '../common/int64.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthRequest, AuthUser, authUserInclude } from './auth.types.js';
import { bearerToken } from './bearer.js';
import { Roles } from './roles.decorator.js';
import { SessionService } from './session.service.js';

export const USER_HEADER = 'x-user-id';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  /** Authenticates via bearer token (or the dev X-User-Id header when allowed) and enforces @Roles. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const user = await this.authenticate(request);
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

  /** Resolves the caller from a bearer token first, falling back to the dev header. */
  private async authenticate(request: AuthRequest): Promise<AuthUser> {
    const token = bearerToken(request);
    if (token) {
      const user = await this.sessions.resolve(token);
      if (!user) throw new UnauthorizedException('Session expired or invalid');
      return user;
    }
    if (this.config.get('AUTH_ALLOW_USER_HEADER') === 'false') {
      throw new UnauthorizedException('Missing bearer token');
    }
    return this.fromUserHeader(request);
  }

  /** Dev-only identity: loads the active user named by the X-User-Id header. */
  private async fromUserHeader(request: AuthRequest): Promise<AuthUser> {
    const header = request.header(USER_HEADER);
    const id = header ? parseInt64Id(header) : null;
    if (id === null) {
      throw new UnauthorizedException('Missing or invalid X-User-Id header');
    }
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: authUserInclude,
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Unknown or inactive user');
    }
    return user;
  }
}
