// Personnel portal client. Thin wrapper over api/http.js; kept so existing imports keep working.
import { getApiBaseUrl, httpRequest, readMainSession } from "../../api/http";

export function getAuthSession() {
  return readMainSession();
}

export function getApiBase() {
  return getApiBaseUrl();
}

// Returns { data, totalCount } like before (totalCount comes from X-Total-Count).
export async function apiRequest(path, options = {}) {
  const session = readMainSession();
  const { data, totalCount } = await httpRequest(path, {
    ...options,
    token: options.headers?.Authorization ? undefined : session?.token || undefined,
  });
  return { data, totalCount };
}
