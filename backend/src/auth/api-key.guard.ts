import { timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  /** Allows service-to-service calls whose X-Api-Key matches INGEST_API_KEY; disabled when the key is unset. */
  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('INGEST_API_KEY');
    if (!expected) {
      throw new ForbiddenException('Ingestion is disabled');
    }
    const provided = context
      .switchToHttp()
      .getRequest<Request>()
      .header('x-api-key');
    const a = Buffer.from(provided ?? '');
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid API key');
    }
    return true;
  }
}
