import { apiFetch } from "./api";
import { clearToken, saveToken } from "./session";

export async function login(email, password) {
  const session = await apiFetch("/auth/login", {
    method: "POST",
    body: { email: email.trim(), password },
    auth: false,
  });
  saveToken(session.token);
  return session.user;
}

export async function logout() {
  await apiFetch("/auth/logout", { method: "POST", expireOnUnauthorized: false }).catch(() => null);
  clearToken();
}
