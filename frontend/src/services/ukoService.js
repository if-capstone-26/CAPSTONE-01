import { ukoDetail } from "../mocks/ukoDetail";
import { apiFetch } from "./api";

export function getCurrentUser() {
  return apiFetch("/me");
}

export function getUkoDetail(code, period) {
  const query = period ? `?period=${encodeURIComponent(period)}` : "";
  return apiFetch(`/uko/${encodeURIComponent(code)}${query}`);
}

// Rekomendasi masih mock sampai API rekomendasi tersedia
export async function getRecommendations() {
  return ukoDetail.recommendations;
}

export async function saveRecommendations(ukoCode, selectedIds) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return { ukoCode, selectedIds };
}
