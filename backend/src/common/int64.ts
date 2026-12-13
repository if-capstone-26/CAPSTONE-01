const INT64_MAX = 9223372036854775807n;

/** Parses a non-negative decimal id that fits a Postgres bigint, or returns null for anything else. */
export function parseInt64Id(value: string): bigint | null {
  if (!/^\d+$/.test(value)) return null;
  const id = BigInt(value);
  return id <= INT64_MAX ? id : null;
}
