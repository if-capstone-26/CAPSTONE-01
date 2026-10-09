import { Prisma } from '../generated/prisma/client.js';

/** Serializes a bigint id as a string so it survives JSON. */
export function toId(id: bigint): string {
  return id.toString();
}

/** Converts a Prisma Decimal to a plain number. */
export function toNumber(value: Prisma.Decimal): number {
  return value.toNumber();
}

/** Formats a DATE column as YYYY-MM-DD. */
export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
