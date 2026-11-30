import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "./apiClient";
import { useVisitors } from "./VisitorContext";
import { usePrisoners } from "./PrisonerContext";

const VisitationContext = createContext(null);
const REJECTION_REASONS_KEY = "wbc_visit_rejection_reasons_v1";
export const MAX_VISITORS_PER_BOOKING = 3;

export const VISITATION_SLOT_WINDOWS = [
  { id: "MORNING_1", label: "08:00 - 09:30 (Morning)", period: "Morning", start: "08:00", end: "09:30", maxSlots: 10 },
  { id: "MORNING_2", label: "09:45 - 11:15 (Morning)", period: "Morning", start: "09:45", end: "11:15", maxSlots: 10 },
  { id: "AFTERNOON_1", label: "13:00 - 14:30 (Afternoon)", period: "Afternoon", start: "13:00", end: "14:30", maxSlots: 6 },
  { id: "EVENING_1", label: "15:00 - 16:30 (Late Afternoon)", period: "Late Afternoon", start: "15:00", end: "16:30", maxSlots: 4 },
  { id: "NIGHT_1", label: "17:00 - 18:30 (Near Night)", period: "Near Night", start: "17:00", end: "18:30", maxSlots: 3 },
];

export function getSlotRuleForTime(startTime = "") {
  const hour = Number(String(startTime).split(":")[0]);
  if (Number.isNaN(hour)) return VISITATION_SLOT_WINDOWS[0];
  if (hour < 12) return VISITATION_SLOT_WINDOWS[0];
  if (hour < 15) return VISITATION_SLOT_WINDOWS[2];
  if (hour < 17) return VISITATION_SLOT_WINDOWS[3];
  return VISITATION_SLOT_WINDOWS[4];
}

function normalizeVisitorCount(raw) {
  const candidate =
    raw.visitorCount ??
    raw.VisitorCount ??
    raw.totalVisitors ??
    raw.TotalVisitors ??
    raw.partySize ??
    raw.PartySize ??
    raw.companionCount ??
    raw.CompanionCount;

  if (Array.isArray(raw.visitors)) {
    return Math.min(MAX_VISITORS_PER_BOOKING, Math.max(1, raw.visitors.length));
  }
  const num = Number(candidate);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.min(MAX_VISITORS_PER_BOOKING, Math.max(1, Math.round(num)));
}

function loadSavedReasons() {
  try {
    return JSON.parse(localStorage.getItem(REJECTION_REASONS_KEY) || "{}");
  } catch {
    return {};
  }
}

export function VisitationProvider({ children }) {
  const { visitors, appointments: rawAppointments, refreshVisitors } = useVisitors();
  const { prisoners, restrictions } = usePrisoners();

  const [appointments, setAppointments] = useState([]);
  const [rejectionNotes, setRejectionNotes] = useState(loadSavedReasons);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  const persistReason = useCallback((appointmentId, payload) => {
    setRejectionNotes((prev) => {
      const next = { ...prev, [String(appointmentId)]: payload };
      try {
        localStorage.setItem(REJECTION_REASONS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const deriveRejectionReason = useCallback(
    (appt, visitor, prisoner) => {
      const idKey = String(appt.appointmentID ?? appt.AppointmentID ?? appt.id);
      const saved = rejectionNotes[idKey];
      if (saved?.reason) {
        return {
          reason: saved.reason,
          source: "Recorded Officer Reason",
          ruleCode: saved.ruleCode || "MANUAL_ADMIN_REJECTION",
          rejectedAt: saved.rejectedAt || appt.createdAt || "",
        };
      }
      if (visitor && !visitor.canBookAppointments) {
        return {
          reason: `Visitor verification status is "${visitor.verificationStatus}" (must be Verified).`,
          source: "Rule Engine Fallback",
          ruleCode: "RULE_VISITOR_UNVERIFIED",
          rejectedAt: appt.createdAt || "",
        };
      }
      if (prisoner && ["Released", "Inactive", "Isolation"].includes(String(prisoner.status))) {
        return {
          reason: `Target prisoner is currently in "${prisoner.status}" status.`,
          source: "Rule Engine Fallback",
          ruleCode: "RULE_PRISONER_CUSTODY_BLOCK",
          rejectedAt: appt.createdAt || "",
        };
      }
      return {
        reason: "Rejected during schedule or security review.",
        source: "Rule Engine Fallback",
        ruleCode: "RULE_ADMIN_REVIEW_DECLINED",
        rejectedAt: appt.createdAt || "",
      };
    },
    [rejectionNotes]
  );

  useEffect(() => {
    const visitorMap = new Map(visitors.map((v) => [Number(v.visitorID), v]));
    const prisonerMap = new Map(prisoners.map((p) => [Number(p.id ?? p.prisonerID), p]));

    const enriched = (rawAppointments || []).map((a) => {
      const id = Number(a.appointmentID ?? a.AppointmentID ?? a.id);
      const visitorId = Number(a.visitorID ?? a.VisitorID ?? 0);
      const prisonerId = Number(a.prisonerID ?? a.PrisonerID ?? 0);
      const visitor = visitorMap.get(visitorId) || null;
      const prisoner = prisonerMap.get(prisonerId) || null;
      const status = a.status ?? a.Status ?? "Pending";
      const rejection =
        String(status).toLowerCase() === "rejected"
          ? deriveRejectionReason(a, visitor, prisoner)
          : null;

      return {
        ...a,
        id,
        appointmentID: id,
        visitorID: visitorId,
        prisonerID: prisonerId,
        visitorName: visitor ? visitor.fullName : `Visitor #${visitorId}`,
        visitorStatus: visitor ? visitor.verificationStatus : "Unknown",
        prisonerName: prisoner
          ? `${prisoner.firstName} ${prisoner.lastName}`
          : `Prisoner #${prisonerId}`,
        prisonerStatus: prisoner ? prisoner.status : "Active",
        visitorCount: normalizeVisitorCount(a),
        status,
        rejection,
      };
    });

    setAppointments(enriched);
  }, [rawAppointments, visitors, prisoners, deriveRejectionReason]);

  const getSlotSummaryForDate = useCallback(
    (dateIso) => {
      const targetDate = String(dateIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
      return VISITATION_SLOT_WINDOWS.map((win) => {
        const used = appointments.filter(
          (a) =>
            String(a.appointmentDate).slice(0, 10) === targetDate &&
            !["rejected", "cancelled"].includes(String(a.status).toLowerCase()) &&
            getSlotRuleForTime(a.startTime).id === win.id
        ).length;
        return { ...win, used, remaining: Math.max(0, win.maxSlots - used) };
      });
    },
    [appointments]
  );

  const evaluateBookingRules = useCallback(
    ({ visitorID, prisonerID, appointmentDate, startTime }) => {
      const violations = [];
      const visitor = visitors.find((v) => Number(v.visitorID) === Number(visitorID));
      const prisoner = prisoners.find((p) => Number(p.id ?? p.prisonerID) === Number(prisonerID));
      const slotRule = getSlotRuleForTime(startTime);

      if (!visitor) {
        violations.push({ code: "RULE_VISITOR_NOT_FOUND", message: "Visitor record not found." });
      } else if (!visitor.canBookAppointments) {
        violations.push({
          code: "RULE_VISITOR_UNVERIFIED",
          message: `Visitor is ${visitor.verificationStatus}. Only Verified visitors can book.`,
        });
      }

      if (!prisoner) {
        violations.push({ code: "RULE_PRISONER_NOT_FOUND", message: "Prisoner record not found." });
      } else if (["Released", "Inactive", "Isolation"].includes(String(prisoner.status))) {
        violations.push({
          code: "RULE_PRISONER_CUSTODY_BLOCK",
          message: `Prisoner status is ${prisoner.status}; visitation is blocked.`,
        });
      }

      const bookedInWindow = appointments.filter((a) => {
        const sameDay =
          String(a.appointmentDate).slice(0, 10) === String(appointmentDate).slice(0, 10);
        const activeStatus = !["rejected", "cancelled"].includes(String(a.status).toLowerCase());
        return sameDay && activeStatus && getSlotRuleForTime(a.startTime).id === slotRule.id;
      });

      const remainingSlots = Math.max(0, slotRule.maxSlots - bookedInWindow.length);
      if (remainingSlots <= 0) {
        violations.push({
          code: "RULE_SLOT_CAPACITY_EXCEEDED",
          message: `${slotRule.period} window cap (${slotRule.maxSlots} slots) reached for ${appointmentDate}.`,
        });
      }

      const activeRestrictions = (restrictions || []).filter((r) => r.status === "Active");
      const sameDayPrisonerIds = new Set(
        bookedInWindow
          .map((a) => Number(a.prisonerID))
          .filter((pid) => pid && pid !== Number(prisonerID))
      );
      const hasConflict = activeRestrictions.some((r) => {
        const a = Number(r.prisonerA);
        const b = Number(r.prisonerB);
        const pId = Number(prisonerID);
        return (a === pId && sameDayPrisonerIds.has(b)) || (b === pId && sameDayPrisonerIds.has(a));
      });

      if (hasConflict) {
        violations.push({
          code: "RULE_SEPARATION_CONFLICT",
          message: "Active separation restriction conflicts with another inmate scheduled in this slot.",
        });
      }

      return {
        allowed: violations.length === 0,
        violations,
        slotRule,
        usedSlots: bookedInWindow.length,
        remainingSlots,
      };
    },
    [visitors, prisoners, appointments, restrictions]
  );

  async function decideAppointment(appointmentId, decision, reason = "") {
    const id = Number(appointmentId);
    const cleanReason = String(reason || "").trim();
    if (decision === "Rejected" && !cleanReason) {
      return { ok: false, error: "Enter a rejection reason before rejecting an appointment." };
    }

    setBusyId(id);
    setError("");
    try {
      const approveFlag = decision === "Approved";
      await apiRequest(`/api/VisitAppointments/${id}/decision?approve=${approveFlag}`, {
        method: "PUT",
      });

      if (decision === "Rejected") {
        persistReason(id, {
          reason: cleanReason,
          ruleCode: "MANUAL_ADMIN_REJECTION",
          rejectedAt: new Date().toISOString(),
        });
      }
      await refreshVisitors();
      return { ok: true };
    } catch (err) {
      const msg = err.message || `Failed to mark appointment as ${decision}.`;
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setBusyId(null);
    }
  }

  async function checkInAppointment(appointmentId) {
    const id = Number(appointmentId);
    setBusyId(id);
    setError("");
    try {
      await apiRequest(`/api/VisitAppointments/${id}/check-in`, { method: "PUT" });
      await refreshVisitors();
      return { ok: true };
    } catch (err) {
      const msg = err.message || "Failed to check in visitor.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setBusyId(null);
    }
  }

  async function checkOutAppointment(appointmentId) {
    const id = Number(appointmentId);
    setBusyId(id);
    setError("");
    try {
      await apiRequest(`/api/VisitAppointments/${id}/check-out`, { method: "PUT" });
      await refreshVisitors();
      return { ok: true };
    } catch (err) {
      const msg = err.message || "Failed to check out visitor.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setBusyId(null);
    }
  }

  const pendingAppointments = useMemo(
    () => appointments.filter((a) => String(a.status).toLowerCase() === "pending"),
    [appointments]
  );

  const upcomingAppointments = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return appointments
      .filter((a) => {
        const st = String(a.status).toLowerCase();
        const dateStr = String(a.appointmentDate || "").slice(0, 10);
        return (st === "approved" || st === "checkedin") && (!dateStr || dateStr >= todayIso);
      })
      .sort((a, b) =>
        `${a.appointmentDate} ${a.startTime}`.localeCompare(`${b.appointmentDate} ${b.startTime}`)
      );
  }, [appointments]);

  const slotSummary = useMemo(
    () => getSlotSummaryForDate(new Date().toISOString().slice(0, 10)),
    [getSlotSummaryForDate]
  );

  return (
    <VisitationContext.Provider
      value={{
        appointments,
        pendingAppointments,
        upcomingAppointments,
        slotSummary,
        getSlotSummaryForDate,
        busyId,
        error,
        evaluateBookingRules,
        decideAppointment,
        checkInAppointment,
        checkOutAppointment,
        refreshAppointments: refreshVisitors,
      }}
    >
      {children}
    </VisitationContext.Provider>
  );
}

export function useVisitations() {
  return useContext(VisitationContext);
}