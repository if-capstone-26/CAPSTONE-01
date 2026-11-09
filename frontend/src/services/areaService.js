import { apiFetch } from "./api";
import { toAreaDashboard } from "./areaDashboardMapper";

/** Loads the aggregated dashboard of the user's own area; the backend refuses any other area. */
export async function getAreaDashboard(user) {
  if (!user.area) throw new Error("User has no area");
  return toAreaDashboard(await apiFetch(`/areas/${encodeURIComponent(user.area.code)}`));
}
