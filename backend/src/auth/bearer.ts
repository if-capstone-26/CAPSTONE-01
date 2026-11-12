import { Request } from 'express';

/** Extracts the token from an "Authorization: Bearer <token>" header, or null. */
export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.header('authorization') ?? '');
  return match ? match[1] : null;
}
