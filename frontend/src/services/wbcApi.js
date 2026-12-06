// Super Admin console client (and shared helpers such as parseJwtPayload).
// All HTTP work is done by api/http.js; this file keeps the wbcApi.* names the pages use.
import {
  ApiError,
  CONSOLE_TOKEN_KEY,
  CONSOLE_USER_KEY,
  clearConsoleSession,
  getApiBaseUrl,
  httpRequest,
  readMainSession,
  writeMainSession,
} from "../api/http";

export { ApiError };

const API_BASE_URL = getApiBaseUrl();

export function getStoredToken() {
  return (
    sessionStorage.getItem(CONSOLE_TOKEN_KEY) ||
    localStorage.getItem(CONSOLE_TOKEN_KEY) ||
    // Reuse the token from the main portal sign-in so Super Admins are not asked to log in twice.
    readMainSession()?.token ||
    ""
  );
}

export function setStoredSession(token, user, remember = false) {
  clearConsoleSession();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(CONSOLE_TOKEN_KEY, token);
  if (user) {
    storage.setItem(CONSOLE_USER_KEY, JSON.stringify(user));
  }
}

// Full sign-out: also removes the main portal session so logout really logs out.
export function clearStoredSession() {
  clearConsoleSession();
  writeMainSession(null);
}

/**
 * Decodes JWT payload safely without trusting it as sole security (backend enforces RBAC).
 */
export function parseJwtPayload(token) {
  if (!token || typeof token !== "string") return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    const payload = JSON.parse(json);

    // Normalize standard .NET ClaimTypes URIs or short JWT claim names
    const role =
      payload["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"] ||
      payload.role ||
      payload.Role ||
      "";
    const userId =
      payload["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier"] ||
      payload.sub ||
      payload.nameid ||
      payload.userId ||
      null;
    const email =
      payload["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"] ||
      payload.email ||
      "";
    const name =
      payload["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name"] ||
      payload.unique_name ||
      payload.name ||
      email;

    return {
      raw: payload,
      userId: userId !== null ? Number(userId) || userId : null,
      email,
      name,
      role: Array.isArray(role) ? role[0] : role,
      exp: payload.exp ? Number(payload.exp) : null,
    };
  } catch {
    return null;
  }
}

export function isTokenExpired(token) {
  const parsed = parseJwtPayload(token);
  if (!parsed || !parsed.exp) return true;
  // 15-second clock skew buffer
  return Date.now() >= parsed.exp * 1000 - 15000;
}

const HEALTH_PATHS = ["/api/health", "/health", "/api/health/database"];
let healthPath = null;

async function send(path, options = {}) {
  const token = getStoredToken();
  try {
    return await httpRequest(path, { ...options, token: token || undefined });
  } catch (err) {
    if (err?.status === 401 && token) {
      // Expired or revoked token: sign out everywhere (useSuperAdminAuth listens for wbc:unauthorized).
      clearStoredSession();
    }
    throw err;
  }
}

async function request(path, options = {}) {
  const { data } = await send(path, options);
  return data;
}

function toQuery(params = {}) {
  return new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "All")
  ).toString();
}

// CellAssignments and SeparationRestrictions are paged on the server (50 rows by default).
// Asking without a page used to return only the newest 50 rows, so Super Admin occupancy,
// conflict counts and prisoner cell columns were wrong once the data grew. This walks every page.
async function requestAllPages(path, params = {}, pageSize = 200) {
  if (params.page !== undefined) {
    const qs = toQuery(params);
    return request(`${path}${qs ? `?${qs}` : ""}`);
  }

  const maxPages = 500;
  let all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const qs = toQuery({ ...params, page, pageSize });
    const { data, totalCount } = await send(`${path}?${qs}`);
    const batch = unwrapList(data);
    all = all.concat(batch);
    if (batch.length < pageSize) break;
    if (totalCount != null && all.length >= totalCount) break;
  }
  return all;
}

/** Normalizes both flat arrays `[...]` and enveloped `{ data: [...], pagination: {...} }` responses */
export function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.data)) return res.data;
  if (res && Array.isArray(res.items)) return res.items;
  return [];
}

export const wbcApi = {
  baseUrl: API_BASE_URL,

  // 1. AuthController (/api/Auth)
  auth: {
    login: (credentials) =>
      request("/api/Auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      }),
    register: (data) =>
      request("/api/Auth/register", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    me: () => request("/api/Auth/me"),
    updateMe: (data) =>
      request("/api/Auth/me", {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    changePassword: (data) =>
      request("/api/Auth/change-password", {
        method: "POST",
        body: JSON.stringify(data),
      }),
  },

  // 2. UsersController (/api/Users)
  users: {
    getAll: () => request("/api/Users"),
    getById: (id) => request(`/api/Users/${id}`),
    assignableRoles: () => request("/api/Users/assignable-roles"),
    create: (data) =>
      request("/api/Users", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/Users/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    deactivate: (id) =>
      request(`/api/Users/${id}/deactivate`, {
        method: "PATCH",
      }),
    activate: (id) =>
      request(`/api/Users/${id}/activate`, {
        method: "PATCH",
      }),
    resetPassword: (id, data) =>
      request(`/api/Users/${id}/reset-password`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
  },

  // 3. RolesController (/api/Roles)
  roles: {
    getAll: () => request("/api/Roles"),
    getById: (id) => request(`/api/Roles/${id}`),
  },

  // 4. PrisonersController (/api/Prisoners)
  prisoners: {
    getAll: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== "All")
      ).toString();
      return request(`/api/Prisoners${qs ? `?${qs}` : ""}`);
    },
    getById: (id) => request(`/api/Prisoners/${id}`),
    create: (data) =>
      request("/api/Prisoners", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/Prisoners/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    // The API marks the prisoner Inactive on DELETE (there is no PATCH .../deactivate route).
    deactivate: (id) =>
      request(`/api/Prisoners/${id}`, {
        method: "DELETE",
      }),
  },

  // 5. CellsController (/api/Cells)
  cells: {
    getAll: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== "All")
      ).toString();
      return request(`/api/Cells${qs ? `?${qs}` : ""}`);
    },
    getById: (id) => request(`/api/Cells/${id}`),
    create: (data) =>
      request("/api/Cells", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/Cells/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    deactivate: (id) =>
      request(`/api/Cells/${id}`, {
        method: "DELETE",
      }),
  },

  // 6. CellAssignmentsController (/api/CellAssignments)
  cellAssignments: {
    // params: { active, prisonerId, cellId } and optionally { page, pageSize } for one page only.
    getAll: (params = {}) => requestAllPages("/api/CellAssignments", params),
    getById: (id) => request(`/api/CellAssignments/${id}`),
    create: (data) =>
      request("/api/CellAssignments", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/CellAssignments/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    // Release = DELETE /api/CellAssignments/{id}?reason=... (sets ReleasedAt; history is kept).
    release: (id, data = {}) => {
      const reason = data.reason ?? data.remarks ?? "";
      return request(
        `/api/CellAssignments/${id}${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`,
        { method: "DELETE" }
      );
    },
    transfer: (data) =>
      request("/api/CellAssignments/transfer", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    // AI cell recommendations (Gemini with rule-based fallback). Allowed for Super Admin.
    recommendations: (prisonerId) =>
      request(`/api/CellAssignments/recommendations?prisonerId=${encodeURIComponent(prisonerId)}`),
    recordRecommendationOutcome: (data) =>
      request("/api/CellAssignments/recommendations/outcome", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    recommendationStatus: () => request("/api/CellAssignments/recommendations/status"),
    recommendationHistory: (limit = 50) =>
      request(`/api/CellAssignments/recommendations/history?limit=${encodeURIComponent(limit)}`),
  },

  // 7. SeparationRestrictionsController (/api/SeparationRestrictions)
  separationRestrictions: {
    getAll: (params = {}) => requestAllPages("/api/SeparationRestrictions", params),
    getById: (id) => request(`/api/SeparationRestrictions/${id}`),
    create: (data) =>
      request("/api/SeparationRestrictions", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/SeparationRestrictions/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    deactivate: (id, reason = "") =>
      request(
        `/api/SeparationRestrictions/${id}${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`,
        { method: "DELETE" }
      ),
    // The API reactivates an inactive restriction when the same prisoner pair is posted again.
    reactivate: ({ prisonerID1, prisonerID2, reason }) =>
      request("/api/SeparationRestrictions", {
        method: "POST",
        body: JSON.stringify({ prisonerID1, prisonerID2, reason }),
      }),
  },

  // 8. VisitorsController (/api/Visitors)
  visitors: {
    getAll: () => request("/api/Visitors"),
    getById: (id) => request(`/api/Visitors/${id}`),
    /**
     * Authorized server-side AES-256-GCM decryption endpoint.
     * Logs VIEW_VERIFICATION_ID in backend AuditLogs. Never cache in localStorage.
     */
    getVerificationId: (id) => request(`/api/Visitors/${id}/verification-id`),
    updateVerification: (id, data) =>
      request(`/api/Visitors/${id}/verification`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    deactivate: (id) =>
      request(`/api/Visitors/${id}`, {
        method: "DELETE",
      }),
    getProfileUpdateRequests: (status = "") =>
      request(`/api/Visitors/profile-update-requests${status ? `?status=${encodeURIComponent(status)}` : ""}`),
    decideProfileUpdateRequest: (requestId, approve, data = {}) =>
      request(`/api/Visitors/profile-update-requests/${requestId}/decision?approve=${Boolean(approve)}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
  },

  // 9. VisitAppointmentsController (/api/VisitAppointments)
  visitAppointments: {
    getAll: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== "All")
      ).toString();
      return request(`/api/VisitAppointments${qs ? `?${qs}` : ""}`);
    },
    getById: (id) => request(`/api/VisitAppointments/${id}`),
    create: (data) =>
      request("/api/VisitAppointments", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    approve: (id, data = null) =>
      request(`/api/VisitAppointments/${id}/decision?approve=true`, {
        method: "PUT",
        ...(data ? { body: JSON.stringify(data) } : {}),
      }),
    reject: (id, data = {}) =>
      request(`/api/VisitAppointments/${id}/decision?approve=false`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    checkIn: (id) =>
      request(`/api/VisitAppointments/${id}/check-in`, {
        method: "PUT",
      }),
    checkOut: (id) =>
      request(`/api/VisitAppointments/${id}/check-out`, {
        method: "PUT",
      }),
    cancel: (id) =>
      request(`/api/VisitAppointments/${id}`, {
        method: "DELETE",
      }),
  },

  // 10. PrisonerSentencesController (/api/PrisonerSentences)
  prisonerSentences: {
    getAll: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== "All")
      ).toString();
      return request(`/api/PrisonerSentences${qs ? `?${qs}` : ""}`);
    },
    getByPrisoner: (prisonerId) => request(`/api/PrisonerSentences?prisonerId=${prisonerId}`),
    create: (data) =>
      request("/api/PrisonerSentences", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      request(`/api/PrisonerSentences/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
  },

  // 11. AuditLogsController (/api/AuditLogs)
  auditLogs: {
    getAll: (page = 1, pageSize = 20, sort = "newest") =>
      request(`/api/AuditLogs?page=${page}&pageSize=${pageSize}&sort=${encodeURIComponent(sort)}`),
    getById: (id) => request(`/api/AuditLogs/${id}`),
  },

  // 13. WarehouseController (/api/warehouse) - read-only BI data from db_warehouse
  warehouse: {
    // params: { from: "YYYY-MM-DD", to: "YYYY-MM-DD" } (both optional, inclusive)
    analytics: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
      ).toString();
      return request(`/api/warehouse/analytics${qs ? `?${qs}` : ""}`);
    },
    etlStatus: () => request("/api/warehouse/etl-status"),
  },

  // 12. ReportsController (/api/Reports)
  reports: {
    prisonerOverview: () => request("/api/Reports/prisoner-overview"),
    cellOccupancy: () => request("/api/Reports/cell-occupancy"),
    prisonerClassification: () => request("/api/Reports/prisoner-classification"),
    admissionTrends: (params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== "")
      ).toString();
      return request(`/api/Reports/admission-trends${qs ? `?${qs}` : ""}`);
    },
    visitationSummary: () => request("/api/Reports/visitation-summary"),
    assignmentSummary: () => request("/api/Reports/assignment-summary"),
  },

  // Health Check
  system: {
    // The backend exposes the same check at several routes (see Program.cs). Try each once,
    // remember the one that answers, and only fail if none do. Avoids a 404 storm in the console.
    health: async () => {
      const candidates = healthPath ? [healthPath] : HEALTH_PATHS;
      let lastErr;
      for (const path of candidates) {
        try {
          const res = await request(path);
          healthPath = path;
          return res;
        } catch (err) {
          lastErr = err;
          if (err.status !== 404) break; // real failure (503, network): don't mask it
        }
      }
      healthPath = null;
      if (lastErr?.status === 404) {
        throw new ApiError(
          "Health route not found on the running API. Restart the backend (dotnet run) so it picks up the /health endpoints.",
          404
        );
      }
      throw lastErr;
    },
  },
};