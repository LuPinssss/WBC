export function getAuthSession() {
  try {
    const raw = localStorage.getItem("wbc_auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const token =
      parsed?.token ||
      parsed?.Token ||
      parsed?.accessToken ||
      parsed?.jwt ||
      null;
    return { ...parsed, token };
  } catch {
    return null;
  }
}

export function getApiBase() {
  const session = getAuthSession();
  const envUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
  if (envUrl) return envUrl;

  if (session?.apiBase) {
    return String(session.apiBase).trim().replace(/\/+$/, "");
  }

  const host = window.location.hostname || "localhost";
  if (host === "localhost" || host === "127.0.0.1") {
    return "";
  }

  return `http://${host}:5214`;
}

export async function apiRequest(path, options = {}) {
  const session = getAuthSession();
  const base = getApiBase();
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (session?.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const response = await fetch(`${base}${cleanPath}`, {
    ...options,
    headers,
  });

  const totalHeader = response.headers.get("X-Total-Count");
  const totalCount = totalHeader != null ? Number(totalHeader) : null;

  const contentType = response.headers.get("content-type") || "";
  let payload = null;
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => "");
    payload = text || null;
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    if (typeof payload === "string" && payload.trim()) {
      message = payload;
    } else if (payload && typeof payload === "object") {
      if (payload.message) {
        message = payload.message;
      } else if (payload.errors && typeof payload.errors === "object") {
        const flat = Object.values(payload.errors).flat().join(" ");
        if (flat) message = flat;
      } else if (payload.title) {
        message = payload.title;
      }
    }
    const err = new Error(message);
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return { data: payload, totalCount };
}