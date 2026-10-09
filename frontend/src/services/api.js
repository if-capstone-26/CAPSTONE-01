const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";
const USER_ID = import.meta.env.VITE_USER_ID;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Panggil backend dengan header identitas dev (X-User-Id)
export async function apiFetch(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (USER_ID) headers["X-User-Id"] = USER_ID;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? response.statusText);
  }
  return data;
}
