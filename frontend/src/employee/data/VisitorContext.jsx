import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, getAuthSession } from "./apiClient";

const VisitorContext = createContext(null);

function normalizeVisitor(raw) {
  const visitorID = Number(raw.visitorID ?? raw.VisitorID ?? raw.id);
  const userID = Number(raw.userID ?? raw.UserID ?? 0);
  const firstName = raw.firstName ?? raw.FirstName ?? "";
  const lastName = raw.lastName ?? raw.LastName ?? "";
  const contactNumber = raw.contactNumber ?? raw.ContactNumber ?? "";
  const relationshipToPrisoner =
    raw.relationshipToPrisoner ?? raw.RelationshipToPrisoner ?? "";
  const validIDType = raw.validIDType ?? raw.ValidIDType ?? "";
  const verificationStatus =
    raw.verificationStatus ?? raw.VerificationStatus ?? "Pending";
  const createdAt = raw.createdAt ?? raw.CreatedAt ?? "";

  // Account status visibility: backend response omits raw user.isActive unless present;
  // DELETE /api/Visitors/{id} deactivates linked user account.
  const rawActive = raw.isActive ?? raw.IsActive ?? raw.accountActive ?? null;
  const accountStatus =
    rawActive === false
      ? "Inactive"
      : rawActive === true
      ? "Active"
      : "Pending / Active (Admin Managed)";

  return {
    id: visitorID,
    visitorID,
    userID,
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim() || `Visitor #${visitorID}`,
    contactNumber,
    relationshipToPrisoner,
    validIDType,
    verificationStatus,
    canBookAppointments: String(verificationStatus).toLowerCase() === "verified",
    accountStatus,
    createdAt,
  };
}

function normalizeAppointment(raw) {
  return {
    id: Number(raw.appointmentID ?? raw.AppointmentID ?? raw.id),
    appointmentID: Number(raw.appointmentID ?? raw.AppointmentID ?? raw.id),
    visitorID: Number(raw.visitorID ?? raw.VisitorID ?? 0),
    prisonerID: Number(raw.prisonerID ?? raw.PrisonerID ?? 0),
    appointmentDate: raw.appointmentDate ?? raw.AppointmentDate ?? "",
    startTime: raw.startTime ?? raw.StartTime ?? "",
    endTime: raw.endTime ?? raw.EndTime ?? "",
    purpose: raw.purpose ?? raw.Purpose ?? "",
    status: raw.status ?? raw.Status ?? "Pending",
    checkInTime: raw.checkInTime ?? raw.CheckInTime ?? null,
    checkOutTime: raw.checkOutTime ?? raw.CheckOutTime ?? null,
    createdAt: raw.createdAt ?? raw.CreatedAt ?? "",
  };
}

export function VisitorProvider({ children }) {
  const session = getAuthSession();
  const roles = Array.isArray(session?.roles)
    ? session.roles
    : session?.role
    ? [session.role]
    : [];
  const isAdminOrSuperAdmin = roles.some((r) =>
    ["super admin", "administrator"].includes(String(r).toLowerCase())
  );

  const [visitors, setVisitors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [pendingProfileUpdates, setPendingProfileUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refreshVisitors = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [vRes, aRes, pRes] = await Promise.all([
        apiRequest("/api/Visitors"),
        apiRequest("/api/VisitAppointments").catch(() => ({ data: [] })),
        apiRequest("/api/Visitors/profile-update-requests?status=Pending").catch(() => ({ data: [] })),
      ]);

      const vList = Array.isArray(vRes.data) ? vRes.data.map(normalizeVisitor) : [];
      const aList = Array.isArray(aRes.data)
        ? aRes.data.map(normalizeAppointment)
        : [];
      const pList = Array.isArray(pRes.data) ? pRes.data : [];

      setVisitors(vList);
      setAppointments(aList);
      setPendingProfileUpdates(pList);
    } catch (err) {
      setError(err.message || "Failed to load visitors.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshVisitors();
  }, [refreshVisitors]);

  async function revealVerificationId(visitorId) {
    const id = Number(visitorId);
    try {
      const { data } = await apiRequest(`/api/Visitors/${id}/verification-id`);
      return {
        ok: true,
        data: {
          visitorID: Number(data.visitorID ?? data.VisitorID ?? id),
          firstName: data.firstName ?? data.FirstName ?? "",
          lastName: data.lastName ?? data.LastName ?? "",
          validIDType: data.validIDType ?? data.ValidIDType ?? "",
          validIDNumber: data.validIDNumber ?? data.ValidIDNumber ?? "",
          verificationStatus:
            data.verificationStatus ?? data.VerificationStatus ?? "Pending",
        },
      };
    } catch (err) {
      return { ok: false, error: err.message || "Could not retrieve ID." };
    }
  }

  async function updateVisitor(visitorId, dto) {
    const id = Number(visitorId);
    try {
      const payload = {
        FirstName: String(dto.firstName ?? "").trim(),
        LastName: String(dto.lastName ?? "").trim(),
        ContactNumber: String(dto.contactNumber ?? "").trim(),
        RelationshipToPrisoner: dto.relationshipToPrisoner
          ? String(dto.relationshipToPrisoner).trim()
          : null,
        ValidIDType: dto.validIDType ? String(dto.validIDType).trim() : null,
        ValidIDNumber: dto.validIDNumber ? String(dto.validIDNumber).trim() : null,
      };

      const { data } = await apiRequest(`/api/Visitors/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      await refreshVisitors();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message || "Failed to update visitor." };
    }
  }

  async function deactivateVisitorAccount(visitorId) {
    const id = Number(visitorId);
    try {
      const { data } = await apiRequest(`/api/Visitors/${id}`, {
        method: "DELETE",
      });
      setVisitors((prev) =>
        prev.map((v) =>
          v.visitorID === id ? { ...v, accountStatus: "Inactive" } : v
        )
      );
      await refreshVisitors();
      return { ok: true, data };
    } catch (err) {
      return {
        ok: false,
        error: err.message || "Failed to deactivate visitor account.",
      };
    }
  }

  return (
    <VisitorContext.Provider
      value={{
        visitors,
        appointments,
        pendingProfileUpdates,
        loading,
        error,
        isAdminOrSuperAdmin,
        refreshVisitors,
        revealVerificationId,
        updateVisitor,
        deactivateVisitorAccount,
      }}
    >
      {children}
    </VisitorContext.Provider>
  );
}

export function useVisitors() {
  return useContext(VisitorContext);
}