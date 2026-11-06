import { ApiError, apiFetch } from "./api";
import { UKO_DASHBOARDS } from "../mocks/ukoDashboard";

export function getCurrentUser() {
  return apiFetch("/me");
}

const MOCK_DELAY_MS = 300;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findDashboard(code) {
  const dashboard = UKO_DASHBOARDS[code?.toUpperCase()];
  if (!dashboard) throw new ApiError(404, "Data dashboard unit ini belum tersedia");
  return dashboard;
}

export async function getUkoDashboard(code) {
  await wait(MOCK_DELAY_MS);
  const dashboard = { ...findDashboard(code) };
  delete dashboard.summary;
  return dashboard;
}

export async function getConditionSummary(code) {
  await wait(MOCK_DELAY_MS * 2);
  return findDashboard(code).summary;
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
