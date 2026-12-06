// The one HTTP layer for every portal (visitor, personnel, administrator, super admin).
//
// api/client.js, employee/data/apiClient.js and services/wbcApi.js used to each have their
// own fetch code, base-URL rules and error parsing. They now all call httpRequest() below
// and only keep their old function names, so existing pages did not have to change.

// Where the API lives.
//  - VITE_API_URL (or VITE_API_BASE_URL) when set, e.g. https://api.wbc.example.gov
//    (a trailing /api is accepted and removed).
//  - Otherwise the website's own origin: the Vite dev server and the Docker nginx
//    both forward /api and /health to the ASP.NET Core API, so no CORS is needed.
export function getApiBaseUrl() {
  const configured = String(
    import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || ""
  ).trim();
  return configured.replace(/\/+$/, "").replace(/\/api$/i, "");
}

// Paths may be written as "/api/Cells", "/cells" or "cells"; all become "/api/...".
// Root health routes ("/health") are left alone.
export function normalizeApiPath(path) {
  let clean = String(path || "").trim();
  if (!clean.startsWith("/")) clean = `/${clean}`;
  if (/^\/(api|health)(\/|$|\?)/i.test(clean)) return clean;
  return `/api${clean}`;
}

export class ApiError extends Error {
  constructor(message, status, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    // Older callers read err.data or err.payload; keep both names working.
    this.data = details;
    this.payload = details;
  }
}

export function describeApiError(status, payload) {
  if (typeof payload === "string" && payload.trim()) return payload.trim();
  if (payload && typeof payload === "object") {
    if (payload.message) return String(payload.message);
    if (payload.errors && typeof payload.errors === "object") {
      const flat = Object.values(payload.errors).flat().filter(Boolean).join(" ");
      if (flat) return flat;
    }
    if (payload.title) return String(payload.title);
  }
  if (status === 403) return "Access denied: insufficient role permissions.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  return `Request failed (${status}).`;
}

/**
 * Sends one request to the API.
 * @param {string} path      e.g. "/api/Cells" or "/cells"
 * @param {object} options   fetch options plus { token } (JWT to send, if any)
 * @returns {Promise<{ data: any, status: number, headers: Headers, totalCount: number|null }>}
 * @throws {ApiError} for network failures (status 0) and non-2xx answers
 */
export async function httpRequest(path, options = {}) {
  const { token, headers: extraHeaders, ...fetchOptions } = options;
  const base = getApiBaseUrl();
  const url = `${base}${normalizeApiPath(path)}`;

  const headers = {
    Accept: "application/json",
    ...(fetchOptions.body !== undefined && fetchOptions.body !== null
      ? { "Content-Type": "application/json" }
      : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extraHeaders || {}),
  };

  let response;
  try {
    response = await fetch(url, { ...fetchOptions, headers });
  } catch (networkErr) {
    throw new ApiError(
      `Unable to reach the WBC API${base ? ` at ${base}` : ""}. Make sure the ASP.NET Core backend is running.`,
      0,
      networkErr
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = /application\/(problem\+)?json/i.test(contentType);
  let data = null;
  if (response.status !== 204) {
    data = isJson
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "");
    if (data === "") data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      // Lets any portal react to an expired or revoked session.
      window.dispatchEvent(new CustomEvent("wbc:unauthorized"));
    }
    throw new ApiError(describeApiError(response.status, data), response.status, data);
  }

  const totalHeader = response.headers.get("X-Total-Count");
  return {
    data,
    status: response.status,
    headers: response.headers,
    totalCount: totalHeader != null && totalHeader !== "" ? Number(totalHeader) : null,
  };
}

// ---- Sessions ---------------------------------------------------------------
// The main login page stores { token, role, ... } under "wbc_auth" (localStorage).
// The Super Admin console's own sign-in stores "wbc_jwt_token" (session or local storage).
export const MAIN_SESSION_KEY = "wbc_auth";
export const CONSOLE_TOKEN_KEY = "wbc_jwt_token";
export const CONSOLE_USER_KEY = "wbc_auth_user";

export function readMainSession() {
  try {
    const parsed = JSON.parse(localStorage.getItem(MAIN_SESSION_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return null;
    const token = parsed.token || parsed.Token || parsed.accessToken || parsed.jwt || null;
    return { ...parsed, token };
  } catch {
    return null;
  }
}

export function writeMainSession(session) {
  if (session) localStorage.setItem(MAIN_SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(MAIN_SESSION_KEY);
}

export function clearConsoleSession() {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(CONSOLE_TOKEN_KEY);
    storage.removeItem(CONSOLE_USER_KEY);
  }
}
