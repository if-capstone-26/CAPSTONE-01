import { apiFetch } from "./api";
import { toAreaDashboard } from "./areaDashboardMapper";

const SUMMARY_PERIOD = "7d";

export async function getAreaDashboard(user) {
  const summaries = await apiFetch("/uko");
  const details = await Promise.all(
    summaries.map((summary) => apiFetch(`/uko/${encodeURIComponent(summary.code)}?period=${SUMMARY_PERIOD}`))
  );
  return toAreaDashboard(user, details);
}
