import { Request } from 'express';
import { Prisma } from '../generated/prisma/client.js';

export const authUserInclude = {
  uko: true,
  area: true,
  region: true,
} satisfies Prisma.UserInclude;

export type AuthUser = Prisma.UserGetPayload<{
  include: typeof authUserInclude;
}>;

export type AuthRequest = Request & { user?: AuthUser };
