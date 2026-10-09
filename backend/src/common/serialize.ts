/** Serializes a bigint id as a string so it survives JSON. */
export function toId(id: bigint): string {
  return id.toString();
}
