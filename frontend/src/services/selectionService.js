import { apiFetch } from "./api";

const HISTORY_SIZE = 20;

export function toLatestSelection(history) {
  const [latest] = history.items;
  if (!latest) return null;
  const picks = history.items.filter((item) => item.run.id === latest.run.id);
  const selectedAt = picks.map((item) => item.selectedAt).sort()[0];
  return {
    runId: latest.run.id,
    selectedBy: latest.user.name,
    selectedAt,
    items: picks.map((item) => ({ id: item.id, text: item.recommendation.title })),
  };
}

export async function getLatestSelection(ukoCode) {
  const history = await apiFetch(`/selections?ukoCode=${encodeURIComponent(ukoCode)}&pageSize=${HISTORY_SIZE}`);
  return toLatestSelection(history);
}
