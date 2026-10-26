import { isActionable } from "./severity";


const storageKey = (ukoCode) => `ews-seen:${ukoCode}`;

function signature(alerts) {
  return alerts
    .filter(isActionable)
    .map((alert) => alert.id)
    .sort()
    .join("|");
}

export function shouldShowEws(ukoCode, alerts) {
  const current = signature(alerts);
  if (!current) return false;
  try {
    return sessionStorage.getItem(storageKey(ukoCode)) !== current;
  } catch {
    return true;
  }
}

export function markEwsSeen(ukoCode, alerts) {
  try {
    sessionStorage.setItem(storageKey(ukoCode), signature(alerts));
  } catch {
    // sessionStorage tidak tersedia; pop-up akan muncul lagi
  }
}
