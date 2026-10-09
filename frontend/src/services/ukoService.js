import { ApiError, apiFetch } from "./api";

export function getCurrentUser() {
  return apiFetch("/me");
}

export function getUkoDetail(code, period) {
  const query = period ? `?period=${encodeURIComponent(period)}` : "";
  return apiFetch(`/uko/${encodeURIComponent(code)}${query}`);
}

// Ambil set rekomendasi terakhir; buat baru jika belum ada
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

// Ratakan cluster menjadi daftar yang dipakai RecommendationPanel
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
