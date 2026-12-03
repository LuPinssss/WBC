import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { apiRequest } from "./apiClient";
import { useVisitors } from "./VisitorContext";
import { usePrisoners } from "./PrisonerContext";
import {
  MAX_VISITORS_PER_BOOKING,
  VISITATION_SLOT_WINDOWS,
  formatSlotTimeLabel,
  getPhilippineDateIso,
  getSlotRuleForTime,
  parseVisitorCountFromPurpose,
} from "../../constants/visitationSlots";

const VisitationContext = createContext(null);
const REJECTION_REASONS_KEY = "wbc_visit_rejection_reasons_v1";
export { MAX_VISITORS_PER_BOOKING, VISITATION_SLOT_WINDOWS, getSlotRuleForTime };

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
  if (Number.isFinite(num) && num > 0) {
    return Math.min(MAX_VISITORS_PER_BOOKING, Math.max(1, Math.round(num)));
  }
  const parsedFromPurpose = parseVisitorCountFromPurpose(raw.purpose ?? raw.Purpose);
  return parsedFromPurpose || 1;
}

function loadSavedReasons() {
  try {
    return JSON.parse(localStorage.getItem(REJECTION_REASONS_KEY) || "{}");
  } catch {
    return {};
  }
}

export function VisitationProvider({ children }) {
  const {
    visitors,
    appointments: rawAppointments,
    loading: visitorsLoading,
    refreshVisitors,
  } = useVisitors();
  const { prisoners, restrictions, loading: prisonersLoading } = usePrisoners();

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
      const serverReason = appt.rejectionReason ?? appt.RejectionReason;
      if (serverReason) {
        return {
          reason: serverReason,
          source: "Recorded Officer Reason",
          ruleCode: "MANUAL_ADMIN_REJECTION",
          rejectedAt: appt.approvedAt || appt.createdAt || "",
        };
      }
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

  const appointments = useMemo(() => {
    const visitorMap = new Map(visitors.map((v) => [Number(v.visitorID), v]));
    const prisonerMap = new Map(prisoners.map((p) => [Number(p.id ?? p.prisonerID), p]));

    return (rawAppointments || []).map((a) => {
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
        slotRule: getSlotRuleForTime(a.startTime ?? a.StartTime),
        slotLabel: formatSlotTimeLabel(a.startTime ?? a.StartTime, a.endTime ?? a.EndTime),
        status,
        rejection,
      };
    });
  }, [rawAppointments, visitors, prisoners, deriveRejectionReason]);

  const getSlotSummaryForDate = useCallback(
    (dateIso) => {
      const targetDate = String(dateIso || getPhilippineDateIso()).slice(0, 10);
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
        body: JSON.stringify(
          approveFlag ? {} : { reason: cleanReason, remarks: cleanReason }
        ),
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
    const todayIso = getPhilippineDateIso();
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
    () => getSlotSummaryForDate(getPhilippineDateIso()),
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
        loading: Boolean(visitorsLoading || prisonersLoading),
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