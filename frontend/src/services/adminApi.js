
import { apiRequest } from "../api/client";

function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

// For endpoints that do NOT support pagination.
async function fetchList(path) {
  const response = await apiRequest(path);
  return normalizeList(response);
}

// Only use for endpoints that support page and pageSize.
async function fetchAllPages(path, pageSize = 200) {
  const safePageSize = Math.min(Math.max(1, pageSize), 200);

  let page = 1;
  let all = [];
  let previousPageSignature = null;

  const maxPages = 1000;

  while (page <= maxPages) {
    const sep = path.includes("?") ? "&" : "?";

    const response = await apiRequest(
      `${path}${sep}page=${page}&pageSize=${safePageSize}`
    );

    const batch = normalizeList(response);

    if (batch.length === 0) break;

    // Backend may have ignored pagination and returned everything.
    if (batch.length > safePageSize) {
      return batch;
    }

    // Prevent repeatedly fetching the same page.
    const signature = JSON.stringify(batch);

    if (signature === previousPageSignature) {
      console.warn(`Repeated API page detected: ${path}`);
      break;
    }

    previousPageSignature = signature;

    all = all.concat(batch);

    if (batch.length < safePageSize) break;

    page++;
  }

  if (page > maxPages) {
    throw new Error(`Pagination safety limit reached for ${path}`);
  }

  return all;
}

export const adminApi = {
  // Auth
  login: (credentials) =>
    apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials),
    }),

  // Reports & Analytics
  getPrisonerOverview: () =>
    apiRequest("/reports/prisoner-overview"),

  getCellOccupancy: () =>
    apiRequest("/reports/cell-occupancy"),

  getPrisonerClassification: () =>
    apiRequest("/reports/prisoner-classification"),

  getAdmissionTrends: (months = 6) =>
    apiRequest(`/reports/admission-trends?months=${months}`),

  getVisitationSummary: () =>
    apiRequest("/reports/visitation-summary"),

  getAssignmentSummary: () =>
    apiRequest("/reports/assignment-summary"),

  // Prisoners & Sentences
  getPrisoners: () => fetchList("/prisoners"),

  createPrisoner: (data) =>
    apiRequest("/prisoners", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updatePrisoner: (id, data) =>
    apiRequest(`/prisoners/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  getSentences: () => fetchList("/prisonersentences"),

  createSentence: (data) =>
    apiRequest("/prisonersentences", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateSentence: (id, data) =>
    apiRequest(`/prisonersentences/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // Cells & Assignments
  getCells: () => fetchList("/cells"),

  createCell: (data) =>
    apiRequest("/cells", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateCell: (id, data) =>
    apiRequest(`/cells/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  getCellAssignments: () =>
    fetchAllPages("/cellassignments"),

  createCellAssignment: (data) =>
    apiRequest("/cellassignments", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateCellAssignment: (id, data) =>
    apiRequest(`/cellassignments/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // The API releases an assignment with DELETE /api/cellassignments/{id}?reason=...
  // (there is no /release route; the old POST always failed with 404/405).
  releaseCellAssignment: (id, reason = "") =>
    apiRequest(`/cellassignments/${id}${reason ? `?reason=${encodeURIComponent(reason)}` : ""}`, {
      method: "DELETE",
    }),

  transferCellAssignment: (data) =>
    apiRequest("/cellassignments/transfer", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Separation Restrictions
  getSeparationRestrictions: () =>
    fetchAllPages("/separationrestrictions"),

  createSeparationRestriction: (data) =>
    apiRequest("/separationrestrictions", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateSeparationRestriction: (id, data) =>
    apiRequest(`/separationrestrictions/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // Visitors & Appointments
  getVisitors: () => fetchList("/visitors"),

  getVisitorVerificationId: (id) =>
    apiRequest(`/visitors/${id}/verification-id`),

  updateVisitor: (id, data) =>
    apiRequest(`/visitors/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  getVisitAppointments: () =>
    fetchList("/visitappointments"),

  createVisitAppointment: (data) =>
    apiRequest("/visitappointments", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateVisitAppointment: (id, data) =>
    apiRequest(`/visitappointments/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  approveAppointment: (id, remarks = "") =>
    apiRequest(`/visitappointments/${id}/decision?approve=true`, {
      method: "PUT",
      body: JSON.stringify({ remarks }),
    }),

  rejectAppointment: (id, reason = "") =>
    apiRequest(`/visitappointments/${id}/decision?approve=false`, {
      method: "PUT",
      body: JSON.stringify({ reason, remarks: reason }),
    }),

  checkInAppointment: (id) =>
    apiRequest(`/visitappointments/${id}/check-in`, {
      method: "PUT",
    }),

  checkOutAppointment: (id) =>
    apiRequest(`/visitappointments/${id}/check-out`, {
      method: "PUT",
    }),

  cancelAppointment: (id) =>
    apiRequest(`/visitappointments/${id}`, {
      method: "DELETE",
    }),

  updateVisitorVerification: (id, data) =>
    apiRequest(`/visitors/${id}/verification`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deactivateVisitor: (id) =>
    apiRequest(`/visitors/${id}`, {
      method: "DELETE",
    }),

  // Users, Roles & Audit Logs
  getUsers: () => fetchList("/users"),

  getAssignableRoles: () =>
    apiRequest("/users/assignable-roles").then(normalizeList),

  createUser: (data) =>
    apiRequest("/users", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateUser: (id, data) =>
    apiRequest(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  activateUser: (id) =>
    apiRequest(`/users/${id}/activate`, {
      method: "PATCH",
    }),

  deactivateUser: (id) =>
    apiRequest(`/users/${id}/deactivate`, {
      method: "PATCH",
    }),

  getRoles: () =>
    apiRequest("/roles").then(normalizeList),

  getAuditLogs: (page = 1, pageSize = 50) =>
    apiRequest(`/auditlogs?page=${page}&pageSize=${pageSize}`)
      .then(normalizeList),
};
