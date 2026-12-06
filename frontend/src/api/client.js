// Main portal client (login, sign-up, visitor portal, administrator portal).
// Thin wrapper over api/http.js; kept so existing imports keep working.
import {
  clearConsoleSession,
  httpRequest,
  readMainSession,
  writeMainSession,
} from "./http";

export function getAuthSession() {
  return readMainSession();
}

export function setAuthSession(session) {
  // A new sign-in replaces any older Super Admin console token, so the console
  // never keeps acting as a previous user in the same browser.
  if (session) clearConsoleSession();
  writeMainSession(session);
}

// Returns { data, headers } like before.
export async function apiRequest(path, options = {}) {
  const session = readMainSession();
  const { data, headers } = await httpRequest(path, {
    ...options,
    token: session?.token || undefined,
  });
  return { data, headers };
}
