export function unavailableReason(error) {
  if (error?.status === 403) return "forbidden";
  if (error?.status === 404) return "missing";
  return null;
}
