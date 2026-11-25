import { apiFetch } from "./api";
import { toAreaDashboard } from "./areaDashboardMapper";
import { toRegionalDashboard } from "./regionalDashboardMapper";

export async function getRegionalDashboard(user) {
  const areas = await apiFetch("/areas");
  const dashboards = await Promise.all(areas.map((area) => apiFetch(`/areas/${encodeURIComponent(area.code)}`)));
  return toRegionalDashboard(user.region, dashboards.map(toAreaDashboard));
}
