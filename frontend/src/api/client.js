const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5214/api";

export function getAuthSession() {
  try {
    return JSON.parse(localStorage.getItem("wbc_auth") || "null");
  } catch {
    return null;
  }
}

export function setAuthSession(session) {
  if (session) localStorage.setItem("wbc_auth", JSON.stringify(session));
  else localStorage.removeItem("wbc_auth");
}

export async function apiRequest(path, options = {}) {
  const session = getAuthSession();
  const normalizedBase = BASE_URL.replace(/\/+$/, "");
  const normalizedPath =
    normalizedBase.toLowerCase().endsWith("/api") && path.toLowerCase().startsWith("/api/")
      ? path.slice(4)
      : path;
  const headers = {
    "Content-Type": "application/json",
    ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${normalizedBase}${normalizedPath}`, { ...options, headers });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && data.message) ||
      (typeof data === "string" && data) ||
      `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return { data, headers: res.headers };
}