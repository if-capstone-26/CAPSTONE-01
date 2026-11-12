const TOKEN_KEY = "monitoring-uko:token";
const expiredListeners = new Set();

export const DEV_USER_ID = import.meta.env.VITE_USER_ID || null;

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch {
    return false;
  }
}

export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    return true;
  } catch {
    return false;
  }
}

export function hasToken() {
  return Boolean(getToken());
}

export function onSessionExpired(listener) {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

export function expireSession() {
  clearToken();
  expiredListeners.forEach((listener) => listener());
}
