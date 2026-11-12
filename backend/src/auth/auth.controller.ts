import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { authUserInclude } from './auth.types.js';
import { bearerToken } from './bearer.js';
import { LoginDto } from './login.dto.js';
import { LoginThrottle } from './login-throttle.js';
import { hashPassword, verifyPassword } from './password.js';
import { SessionService } from './session.service.js';
import { toUserProfile } from './user-profile.js';

const INVALID_CREDENTIALS = 'Email atau kata sandi salah.';

let dummyHash: Promise<string> | undefined;

/** Hash compared against when the email is unknown, so response time does not reveal registered emails. */
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword('dummy-password-for-timing');
  return dummyHash;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly throttle: LoginThrottle,
  ) {}

  /** Verifies email and password, then issues a bearer token with the user profile. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() { email, password }: LoginDto) {
    const key = email.trim().toLowerCase();
    if (this.throttle.isBlocked(key)) {
      throw new HttpException(
        'Terlalu banyak percobaan masuk.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: key },
      include: authUserInclude,
    });
    const valid = await verifyPassword(
      password,
      user?.passwordHash ?? (await getDummyHash()),
    );
    if (!user?.passwordHash || !valid) {
      this.throttle.fail(key);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!user.isActive) {
      throw new ForbiddenException('Akun tidak aktif.');
    }

    this.throttle.reset(key);
    const token = await this.sessions.create(user.id);
    return { token, user: toUserProfile(user) };
  }

  /** Revokes the caller's bearer token; always succeeds so the client can clear its state. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: Request) {
    const token = bearerToken(request);
    if (token) await this.sessions.revoke(token);
  }
}
