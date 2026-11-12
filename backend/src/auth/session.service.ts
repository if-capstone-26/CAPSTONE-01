import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthUser, authUserInclude } from './auth.types.js';

const DEFAULT_TTL_HOURS = 12;

/** SHA-256 of a bearer token; only this digest is stored, never the token itself. */
function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Issues a new opaque bearer token for the user, valid for SESSION_TTL_HOURS. */
  async create(userId: bigint): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const hours = Number(
      this.config.get('SESSION_TTL_HOURS') ?? DEFAULT_TTL_HOURS,
    );
    const ttl = Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_TTL_HOURS;
    await this.prisma.session.create({
      data: {
        tokenHash: digest(token),
        userId,
        expiresAt: new Date(Date.now() + ttl * 3_600_000),
      },
    });
    return token;
  }

  /** Returns the active user owning an unexpired token, or null. */
  async resolve(token: string): Promise<AuthUser | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: digest(token) },
      include: { user: { include: authUserInclude } },
    });
    if (!session || session.expiresAt <= new Date()) return null;
    return session.user.isActive ? session.user : null;
  }

  /** Deletes the session behind a token; unknown tokens are ignored. */
  async revoke(token: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { tokenHash: digest(token) },
    });
  }
}
