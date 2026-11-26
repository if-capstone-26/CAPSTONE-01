import { ApiError, apiFetch } from "./api";
import { BASE_PERIOD_ID, PERIOD_IDS, toConditionSummary, toUkoDashboard } from "./ukoDashboardMapper";

export function getCurrentUser() {
  return apiFetch("/me");
}

function getUkoDetail(code, periodId) {
  return apiFetch(`/uko/${encodeURIComponent(code)}?period=${periodId}`);
}

export async function getUkoDashboard(code) {
  const details = await Promise.all(PERIOD_IDS.map((periodId) => getUkoDetail(code, periodId)));
  return toUkoDashboard(Object.fromEntries(PERIOD_IDS.map((periodId, index) => [periodId, details[index]])));
}

export async function getConditionSummary(code) {
  return toConditionSummary(await getUkoDetail(code, BASE_PERIOD_ID));
}

export async function getRecommendations() {
  try {
    return toPanelData(await apiFetch("/recommendations/current"));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    return toPanelData(await apiFetch("/recommendations/runs", { method: "POST" }));
  }
}

export async function saveRecommendations(runId, selectedIds) {
  const run = await apiFetch(`/recommendations/runs/${runId}/selections`, {
    method: "POST",
    body: { itemIds: selectedIds },
  });
  return toPanelData(run);
}

function toPanelData(run) {
  return {
    runId: run.id,
    generatedAt: run.generatedAt,
    items: run.clusters.flatMap((cluster) =>
      cluster.items.map((item) => ({ id: item.id, text: item.title }))
    ),
    selectedIds: run.selectedItemIds,
  };
}
