import { isActionable } from "../utils/status";

const storageKey = (userId, unitCode) => `peringatan-dilihat:${userId}:${unitCode}`;

const alertKey = (alert) => `${alert.id}:${alert.level}`;

function load(userId, unitCode) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(userId, unitCode))) ?? [];
  } catch {
    return [];
  }
}

function save(userId, unitCode, keys) {
  try {
    localStorage.setItem(storageKey(userId, unitCode), JSON.stringify(keys));
    return true;
  } catch {
    return false;
  }
}

export function hasUnseenAlerts(userId, unitCode, alerts) {
  const seen = new Set(load(userId, unitCode));
  return alerts.filter((alert) => isActionable(alert.level)).some((alert) => !seen.has(alertKey(alert)));
}

export function markAlertsSeen(userId, unitCode, alerts) {
  const keys = alerts.filter((alert) => isActionable(alert.level)).map(alertKey);
  save(userId, unitCode, keys);
}
