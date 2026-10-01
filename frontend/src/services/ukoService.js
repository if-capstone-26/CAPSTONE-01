import { ukoDetail } from "../mocks/ukoDetail";

export async function getUkoDetail() {
  return ukoDetail;
}

export async function saveRecommendations(ukoCode, selectedIds) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return { ukoCode, selectedIds };
}