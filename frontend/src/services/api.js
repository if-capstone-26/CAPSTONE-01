import { DEV_USER_ID, expireSession, getToken } from "./session";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function authHeaders() {
  const token = getToken();
  if (token) return { Authorization: `Bearer ${token}` };
  if (DEV_USER_ID) return { "X-User-Id": DEV_USER_ID };
  return {};
}

export async function apiFetch(path, { method = "GET", body, auth = true, expireOnUnauthorized = true } = {}) {
  const headers = { Accept: "application/json", ...(auth ? authHeaders() : {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Tidak dapat terhubung ke server.");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (expireOnUnauthorized && response.status === 401 && headers.Authorization) expireSession();
    throw new ApiError(response.status, data?.message ?? response.statusText);
  }
  return data;
}
