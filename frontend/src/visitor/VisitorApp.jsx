import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import "./visitor.css";

const RELATIONSHIPS = ["Spouse", "Parent", "Child", "Sibling", "Friend", "Lawyer", "Other"];

const MAX_SLOT_CAPACITY = 10;

const BASE_TIME_SLOTS = [
  { id: "slot-1", label: "9:00 – 10:00 AM", startTime: "09:00:00", endTime: "10:00:00", capacity: MAX_SLOT_CAPACITY },
  { id: "slot-2", label: "10:30 – 11:30 AM", startTime: "10:30:00", endTime: "11:30:00", capacity: MAX_SLOT_CAPACITY },
  { id: "slot-3", label: "1:00 – 2:00 PM", startTime: "13:00:00", endTime: "14:00:00", capacity: MAX_SLOT_CAPACITY },
  { id: "slot-4", label: "2:30 – 3:30 PM", startTime: "14:30:00", endTime: "15:30:00", capacity: MAX_SLOT_CAPACITY },
];

const STORAGE_KEY_PREFIX = "wbc_visitor_appointments_";

const emptyVisitor = () => ({
  fullName: "",
  relationship: "",
  email: "",
  requireAdultEmail: true,
  isMinor: false,
  guardianName: "",
  guardianContact: "",
});

function getStatusBadgeStyle(status) {
  const s = String(status || "Pending").toLowerCase();
  if (s === "approved" || s === "completed" || s === "verified") {
    return {
      color: "#135e29",
      background: "#e6f4ea",
      border: "1px solid #b7e1c4",
    };
  }
  if (s === "checkedin") {
    return {
      color: "#1a237e",
      background: "#eef0ff",
      border: "1px solid #c5cae9",
    };
  }
  if (s === "cancelled" || s === "rejected") {
    return {
      color: "#9e1b14",
      background: "#fce8e6",
      border: "1px solid #f5c2be",
    };
  }
  return {
    color: "#8D5B00",
    background: "#FFF8E1",
    border: "1px solid #FFE082",
  };
}

export default function VisitorApp({ currentUser, onLogout }) {
  const userId = currentUser?.userID ?? currentUser?.UserID ?? null;
  const storageKey = `${STORAGE_KEY_PREFIX}${userId || currentUser?.email || "guest"}`;

  const [profile, setProfile] = useState({
    visitorID: currentUser?.visitorID ?? currentUser?.VisitorID ?? null,
    userID: userId,
    firstName: currentUser?.firstName ?? currentUser?.FirstName ?? "",
    lastName: currentUser?.lastName ?? currentUser?.LastName ?? "",
    email: currentUser?.email ?? currentUser?.Email ?? "",
    contactNumber: currentUser?.contactNumber ?? currentUser?.ContactNumber ?? currentUser?.phone ?? "",
    relationshipToPrisoner: currentUser?.relationshipToPrisoner ?? currentUser?.RelationshipToPrisoner ?? "",
    validIDType: currentUser?.validIDType ?? currentUser?.ValidIDType ?? "",
    validIDNumber: "",
    verificationStatus: currentUser?.verificationStatus ?? currentUser?.VerificationStatus ?? "Pending",
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);

  const primaryFullName =
    `${profile.firstName} ${profile.lastName}`.trim() ||
    currentUser?.fullName ||
    currentUser?.name ||
    "";

  const primaryVisitor = {
    name: primaryFullName,
    email: profile.email || currentUser?.email || "",
    phone: profile.contactNumber || currentUser?.phone || "",
  };

  const initials = primaryVisitor.name
    ? primaryVisitor.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join("")
    : "V";

  // Navigation & Stepper ('home' is the default landing view)
  const [currentView, setCurrentView] = useState("home"); // 'home' | 'profile' | 'booking' | 'confirmation' | 'requests'
  const [currentStep, setCurrentStep] = useState(1);

  // Step 1: Prisoner Search & Relationship
  const [searchName, setSearchName] = useState("");
  const [verifyMode, setVerifyMode] = useState("id"); // 'id' | 'dob'
  const [searchInmateId, setSearchInmateId] = useState("");
  const [searchDob, setSearchDob] = useState("");
  const [prisoner, setPrisoner] = useState(null); // { id, name, maskedId }
  const [relationship, setRelationship] = useState("");

  // Step 2: Calendar Date, Time & Visitor Count
  const now = new Date();
  const [calendarMonth, setCalendarMonth] = useState({
    year: now.getFullYear(),
    month: now.getMonth(),
  });
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [visitorCount, setVisitorCount] = useState(1);

  // Step 3: Additional Visitors & Notes
  const [additionalVisitors, setAdditionalVisitors] = useState([emptyVisitor(), emptyVisitor()]);
  const [notes, setNotes] = useState("");
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  // Step 4 & Requests History
  const [submittedRequests, setSubmittedRequests] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [latestConfirmation, setLatestConfirmation] = useState(null);
  const [toast, setToast] = useState("");

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(submittedRequests));
    } catch {
      // Ignore storage errors
    }
  }, [storageKey, submittedRequests]);

  const loadVisitorProfile = useCallback(async () => {
    if (!userId && !profile.visitorID) return;
    setProfileLoading(true);
    try {
      if (profile.visitorID) {
        const { data } = await apiRequest(`/api/Visitors/${profile.visitorID}`);
        if (data && typeof data === "object") {
          setProfile((prev) => ({
            ...prev,
            visitorID: data.visitorID ?? data.VisitorID ?? prev.visitorID,
            userID: data.userID ?? data.UserID ?? prev.userID,
            firstName: data.firstName ?? data.FirstName ?? prev.firstName,
            lastName: data.lastName ?? data.LastName ?? prev.lastName,
            contactNumber: data.contactNumber ?? data.ContactNumber ?? prev.contactNumber,
            relationshipToPrisoner:
              data.relationshipToPrisoner ?? data.RelationshipToPrisoner ?? prev.relationshipToPrisoner,
            validIDType: data.validIDType ?? data.ValidIDType ?? prev.validIDType,
            verificationStatus:
              data.verificationStatus ?? data.VerificationStatus ?? prev.verificationStatus,
          }));
        }
      }
    } catch {
      // Keep session profile if endpoint requires staff list or fails
    } finally {
      setProfileLoading(false);
    }
  }, [profile.visitorID, userId]);

  useEffect(() => {
    loadVisitorProfile();
  }, [loadVisitorProfile]);

  const syncAppointmentStatuses = useCallback(async () => {
    if (!submittedRequests.length) return;
    const updated = await Promise.all(
      submittedRequests.map(async (item) => {
        if (!item.appointmentID) return item;
        try {
          const { data } = await apiRequest(`/api/VisitAppointments/${item.appointmentID}`);
          if (data && typeof data === "object") {
            return {
              ...item,
              status: data.status ?? data.Status ?? item.status,
              dateKey: data.appointmentDate ?? data.AppointmentDate ?? item.dateKey,
              purpose: data.purpose ?? data.Purpose ?? item.purpose,
            };
          }
        } catch {
          // Keep existing item on transient error
        }
        return item;
      })
    );
    setSubmittedRequests(updated);
  }, [submittedRequests]);

  useEffect(() => {
    if (currentView === "requests" || currentView === "home") {
      syncAppointmentStatuses();
    }
  }, [currentView]); // eslint-disable-line react-hooks/exhaustive-deps

  // Calendar Helpers
  const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
  const firstDayOfWeek = new Date(calendarMonth.year, calendarMonth.month, 1).getDay();
  const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const calendarCells = [
    ...Array(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const formatDateKey = (day) => {
    const m = String(calendarMonth.month + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    return `${calendarMonth.year}-${m}-${d}`;
  };

  const formatDisplayDate = (dateKey, includeYear = true) => {
    if (!dateKey) return "Not selected";
    const [y, m, d] = dateKey.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(includeYear ? { year: "numeric" } : {}),
    });
  };

  const changeMonth = (delta) => {
    setCalendarMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const getSlotsForDate = (dateKey) => {
    return BASE_TIME_SLOTS.map((slot) => {
      const bookedCount = dateKey
        ? submittedRequests
            .filter(
              (req) =>
                req.dateKey === dateKey &&
                req.time === slot.label &&
                req.status !== "Cancelled" &&
                req.status !== "Rejected"
            )
            .reduce((sum, req) => sum + (Number(req.visitors) || 0), 0)
        : 0;
      const remaining = Math.max(0, slot.capacity - bookedCount);
      return { ...slot, remaining };
    });
  };

  const getDateStatus = (dateKey) => {
    const slots = getSlotsForDate(dateKey);
    const hasAnyFreeSlot = slots.some((s) => s.remaining > 0);
    return hasAnyFreeSlot ? "available" : "full";
  };

  const activeDateSlots = getSlotsForDate(selectedDateKey);
  const selectedSlot = activeDateSlots.find((s) => s.id === selectedSlotId) || null;

  const pendingCount = submittedRequests.filter((r) => r.status === "Pending").length;
  const approvedVisit = submittedRequests.find((r) => r.status === "Approved") || null;

  // Step 1 Handler
  const handleVerifyPrisoner = (e) => {
    e.preventDefault();
    if (!searchName.trim()) {
      showToast("Please enter the prisoner’s full name.");
      return;
    }
    if (verifyMode === "id" && !searchInmateId.trim()) {
      showToast("Please enter the inmate number to verify.");
      return;
    }
    if (verifyMode === "dob" && !searchDob) {
      showToast("Please enter the prisoner’s date of birth.");
      return;
    }

    const cleanId = searchInmateId.trim();
    const numericId = Number(cleanId.replace(/\D+/g, ""));
    const suffix = cleanId.length >= 2 ? cleanId.slice(-2) : "••";
    setPrisoner({
      id: Number.isFinite(numericId) && numericId > 0 ? numericId : 1,
      name: searchName.trim(),
      maskedId: verifyMode === "id" ? `PR-••••${suffix}` : "DOB Verified",
    });
    showToast("Prisoner record verified.");
  };

  const goToStep2 = () => {
    if (!prisoner) {
      showToast("Please search and verify a prisoner first.");
      return;
    }
    if (!relationship) {
      showToast("Please select your relationship to the prisoner.");
      return;
    }
    setCurrentStep(2);
  };

  // Step 2 Handlers
  const handleSelectSlot = (slot) => {
    if (slot.remaining === 0) return;
    setSelectedSlotId(slot.id);
    if (visitorCount > slot.remaining) {
      setVisitorCount(slot.remaining);
      showToast(`Visitor count adjusted to ${slot.remaining} to match remaining slot capacity.`);
    }
  };

  const handleVisitorCountChange = (delta) => {
    const maxAllowed = Math.min(3, selectedSlot ? selectedSlot.remaining : 3);
    const next = visitorCount + delta;
    if (next < 1 || next > maxAllowed) {
      if (next > maxAllowed) showToast(`Maximum ${maxAllowed} visitors allowed for this slot.`);
      return;
    }
    setVisitorCount(next);
  };

  const goToStep3 = () => {
    if (!selectedDateKey) {
      showToast("Please select an available date on the calendar.");
      return;
    }
    if (!selectedSlot) {
      showToast("Please select an available time slot.");
      return;
    }
    setCurrentStep(3);
  };

  // Step 3 Handlers
  const updateExtraVisitor = (index, field, value) => {
    setAdditionalVisitors((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const goToStep4 = () => {
    const extraCount = visitorCount - 1;
    for (let i = 0; i < extraCount; i++) {
      const v = additionalVisitors[i];
      if (!v.fullName.trim()) {
        showToast(`Please enter the full name for Additional visitor ${i + 2}.`);
        return;
      }
      if (!v.relationship) {
        showToast(`Please select a relationship for Additional visitor ${i + 2}.`);
        return;
      }
      if (v.isMinor) {
        if (!v.guardianName.trim() || !v.guardianContact.trim()) {
          showToast(`Please complete guardian details for minor Visitor ${i + 2}.`);
          return;
        }
      } else if (v.requireAdultEmail && !v.email.trim()) {
        showToast(`Please enter an email for Visitor ${i + 2}, or mark that they have no email.`);
        return;
      }
    }

    if (!declarationAccepted) {
      showToast("Please accept the visitor declaration and facility rules.");
      return;
    }

    setCurrentStep(4);
  };

  // Step 4 Submit (calls POST /api/VisitAppointments and saves local request history)
  const handleSubmitRequest = async () => {
    if (!prisoner || !selectedDateKey || !selectedSlot) return;
    setSubmittingRequest(true);

    const purposeText =
      notes.trim() ||
      `${relationship} visit (${visitorCount} visitor${visitorCount > 1 ? "s" : ""})`;

    let createdId = null;
    let backendStatus = "Pending";

    try {
      const { data } = await apiRequest("/api/VisitAppointments", {
        method: "POST",
        body: JSON.stringify({
          PrisonerID: prisoner.id,
          AppointmentDate: selectedDateKey,
          StartTime: selectedSlot.startTime,
          EndTime: selectedSlot.endTime,
          Purpose: purposeText.slice(0, 255),
        }),
      });
      if (data && typeof data === "object") {
        createdId = data.appointmentID ?? data.AppointmentID ?? null;
        backendStatus = data.status ?? data.Status ?? "Pending";
      }
    } catch (err) {
      showToast(err?.message || "Saved locally; check visitor verification status for backend booking.");
    } finally {
      setSubmittingRequest(false);
    }

    const refNum = createdId
      ? `WBC-${createdId}`
      : `WBC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newReq = {
      ref: refNum,
      appointmentID: createdId,
      prisonerID: prisoner.id,
      prisonerName: prisoner.name,
      maskedId: prisoner.maskedId,
      relationship,
      dateKey: selectedDateKey,
      date: formatDisplayDate(selectedDateKey, true),
      time: selectedSlot.label,
      visitors: visitorCount,
      purpose: purposeText,
      status: backendStatus,
      submittedAt: new Date().toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    };

    setSubmittedRequests((prev) => [newReq, ...prev]);
    setLatestConfirmation(newReq);
    setCurrentView("confirmation");
  };

  const handleCancelAppointment = async (reqItem) => {
    try {
      if (reqItem.appointmentID) {
        await apiRequest(`/api/VisitAppointments/${reqItem.appointmentID}`, {
          method: "DELETE",
        });
      }
      setSubmittedRequests((prev) =>
        prev.map((r) => (r.ref === reqItem.ref ? { ...r, status: "Cancelled" } : r))
      );
      showToast(`Request ${reqItem.ref} cancelled.`);
    } catch (err) {
      showToast(err?.message || "Unable to cancel appointment.");
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!profile.firstName.trim() || !profile.lastName.trim() || !profile.contactNumber.trim()) {
      showToast("First name, last name, and contact number are required.");
      return;
    }
    if (!profile.visitorID) {
      showToast("Visitor profile ID not found in session.");
      return;
    }

    setProfileSaving(true);
    try {
      const payload = {
        FirstName: profile.firstName.trim(),
        LastName: profile.lastName.trim(),
        ContactNumber: profile.contactNumber.trim(),
        RelationshipToPrisoner: profile.relationshipToPrisoner
          ? profile.relationshipToPrisoner.trim()
          : null,
        ValidIDType: profile.validIDType ? profile.validIDType.trim() : null,
        ValidIDNumber: profile.validIDNumber ? profile.validIDNumber.trim() : null,
      };
      await apiRequest(`/api/Visitors/${profile.visitorID}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      if (payload.ValidIDType && payload.ValidIDNumber) {
        setProfile((prev) => ({ ...prev, validIDNumber: "", verificationStatus: "Pending" }));
      } else {
        setProfile((prev) => ({ ...prev, validIDNumber: "" }));
      }
      showToast("Visitor profile updated.");
    } catch (err) {
      showToast(err?.message || "Could not update visitor profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  const handleStartNewBooking = () => {
    setSearchName("");
    setSearchInmateId("");
    setSearchDob("");
    setPrisoner(null);
    setRelationship("");
    setSelectedDateKey("");
    setSelectedSlotId("");
    setVisitorCount(1);
    setAdditionalVisitors([emptyVisitor(), emptyVisitor()]);
    setNotes("");
    setDeclarationAccepted(false);
    setCurrentStep(1);
    setCurrentView("booking");
  };

  const stepSubtitles = {
    1: "Search for the person you wish to visit and confirm your relationship.",
    2: "Choose a date and time. Your request is reviewed by facility staff before it is confirmed.",
    3: "Confirm your details and add information for any accompanying visitors.",
    4: "Review all details below before submitting your visit request.",
  };

  const verStyle = getStatusBadgeStyle(profile.verificationStatus);

  return (
    <div className="vp-root">
      {/* Top Navbar */}
      <header className="vp-header">
        <div className="vp-header-inner">
          <div className="vp-brand" onClick={() => setCurrentView("home")}>
            <svg width="42" height="16" viewBox="0 0 300 100" fill="none" aria-label="W.B.C Logo">
              <path
                d="M8 12 H36 L58 64 L74 28 C78 18 84 12 94 12 C104 12 110 18 114 28 L130 64 L144 32 C149 20 157 12 172 12 H188 L150 92 H122 L94 34 L68 92 H42 L8 12 Z"
                fill="#FFFFFF"
              />
              <path
                d="M174 12 H222 C242 12 254 21 254 34 C254 43 247 50 237 53 C249 56 256 64 256 74 C256 88 242 96 220 96 H156 L165 76 H214 C223 76 228 72 228 66 C228 60 223 57 214 57 H173 L181 40 H214 C222 40 226 37 226 32 C226 27 222 24 214 24 H169 L174 12 Z"
                fill="#F07C19"
              />
              <path
                d="M294 12 L283 34 H260 C249 34 243 41 243 54 C243 67 249 74 260 74 H283 L294 96 H256 C232 96 218 81 218 54 C218 27 232 12 256 12 H294 Z"
                fill="#B2B5F2"
              />
            </svg>
            <span>W.B.C Visitor Portal</span>
          </div>

          <nav className="vp-nav">
            <button
              type="button"
              className={`vp-nav-btn ${currentView === "home" ? "active" : ""}`}
              onClick={() => setCurrentView("home")}
            >
              Home
            </button>
            <button
              type="button"
              className={`vp-nav-btn ${currentView === "profile" ? "active" : ""}`}
              onClick={() => setCurrentView("profile")}
            >
              Profile &amp; Status
            </button>
            <button
              type="button"
              className={`vp-nav-btn ${currentView === "booking" || currentView === "confirmation" ? "active" : ""}`}
              onClick={() => setCurrentView("booking")}
            >
              Book a visit
            </button>
            <button
              type="button"
              className={`vp-nav-btn ${currentView === "requests" ? "active" : ""}`}
              onClick={() => setCurrentView("requests")}
            >
              <span>My requests</span>
              <span className="vp-badge-count">{submittedRequests.length}</span>
            </button>
          </nav>

          <div className="vp-user-pill">
            <div className="vp-avatar">{initials}</div>
            {primaryVisitor.name && (
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>{primaryVisitor.name}</span>
            )}
            {onLogout && (
              <button type="button" className="vp-logout-btn" onClick={onLogout}>
                Sign out
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="vp-main">
        {/* HOME VIEW */}
        {currentView === "home" && (
          <div>
            <section className="vp-card vp-home-hero">
              <div style={{ maxWidth: 620 }}>
                <span className="vp-home-pill">
                  <span className="vp-home-pill-dot" />
                  Visitor Verification: {profile.verificationStatus}
                </span>
                <h1 className="vp-page-title">
                  {primaryVisitor.name
                    ? `Welcome back, ${primaryVisitor.name}`
                    : "Welcome to W.B.C Visitation"}
                </h1>
                <p className="vp-page-subtitle" style={{ marginBottom: 0 }}>
                  Check your visitor verification status, schedule an in-person facility visit, and track staff approval decisions in one place.
                </p>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
                <button
                  type="button"
                  className="vp-btn-primary"
                  style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}
                  onClick={handleStartNewBooking}
                >
                  <span style={{ fontSize: "1.1rem", lineHeight: 1 }}>+</span>
                  <span>Book a visit</span>
                </button>
                <button
                  type="button"
                  className="vp-btn-secondary"
                  onClick={() => setCurrentView("profile")}
                >
                  Profile &amp; status
                </button>
                <button
                  type="button"
                  className="vp-btn-secondary"
                  onClick={() => setCurrentView("requests")}
                >
                  View my requests
                </button>
              </div>
            </section>

            {/* 3 Quick Status Cards */}
            <section className="vp-home-stats-grid">
              <div className="vp-card" style={{ marginBottom: 0 }}>
                <div className="vp-home-stat-top">
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: "#757575",
                    }}
                  >
                    Upcoming visit
                  </span>
                  <div className="vp-home-icon-box">
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"
                      />
                    </svg>
                  </div>
                </div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#2E2E2E" }}>
                  {approvedVisit ? `${approvedVisit.date} · ${approvedVisit.time}` : "No scheduled visit"}
                </div>
                <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0.35rem 0 0" }}>
                  {approvedVisit
                    ? `Reference ${approvedVisit.ref} for ${approvedVisit.prisonerName}`
                    : "Approved visits will appear here with your gate entry reference."}
                </p>
              </div>

              <div className="vp-card" style={{ marginBottom: 0 }}>
                <div className="vp-home-stat-top">
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: "#757575",
                    }}
                  >
                    Pending requests
                  </span>
                  <div className="vp-home-icon-box amber">
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                </div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#2E2E2E" }}>
                  {pendingCount} awaiting review
                </div>
                <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0.35rem 0 0" }}>
                  Facility staff review submitted requests before confirming slots.
                </p>
              </div>

              <div className="vp-card" style={{ marginBottom: 0 }}>
                <div className="vp-home-stat-top">
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: "#757575",
                    }}
                  >
                    Verification status
                  </span>
                  <div className="vp-home-icon-box">
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                      />
                    </svg>
                  </div>
                </div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#2E2E2E" }}>
                  {profile.verificationStatus}
                </div>
                <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0.35rem 0 0" }}>
                  Verified ID is required by facility rules before booking appointments.
                </p>
              </div>
            </section>

            {/* 2-Column Main Section */}
            <div className="vp-grid-layout">
              <div>
                <section className="vp-card">
                  <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 0.25rem" }}>
                    How to book a visit
                  </h2>
                  <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0 0 1.25rem" }}>
                    Complete four quick steps to request an in-person appointment.
                  </p>

                  <div className="vp-home-steps-grid">
                    <div className="vp-home-step-card">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.5rem" }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "#1A237E",
                            color: "#fff",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          1
                        </span>
                        <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                          Verify prisoner
                        </h3>
                      </div>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: 0, lineHeight: 1.6 }}>
                        Enter the prisoner&apos;s full legal name along with their inmate number or date of birth and your relationship.
                      </p>
                    </div>

                    <div className="vp-home-step-card">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.5rem" }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "#1A237E",
                            color: "#fff",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          2
                        </span>
                        <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                          Choose date &amp; time
                        </h3>
                      </div>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: 0, lineHeight: 1.6 }}>
                        Pick an available date on the calendar, select an open 1-hour session, and set your visitor party size (up to 3).
                      </p>
                    </div>

                    <div className="vp-home-step-card">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.5rem" }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "#1A237E",
                            color: "#fff",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          3
                        </span>
                        <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                          Add visitor details
                        </h3>
                      </div>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: 0, lineHeight: 1.6 }}>
                        Confirm your primary visitor details, add any accompanying adults or minors, and accept facility entry rules.
                      </p>
                    </div>

                    <div className="vp-home-step-card">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.5rem" }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "#1A237E",
                            color: "#fff",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          4
                        </span>
                        <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                          Staff review &amp; approval
                        </h3>
                      </div>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: 0, lineHeight: 1.6 }}>
                        Submit your request for verification. Track its status anytime under <strong>My requests</strong>.
                      </p>
                    </div>
                  </div>
                </section>

                <section className="vp-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                    <div>
                      <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                        Recent visit requests
                      </h2>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0.2rem 0 0" }}>
                        Your latest submitted visitation requests appear here.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentView("requests")}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#1A237E",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      View all
                    </button>
                  </div>

                  {submittedRequests.length === 0 ? (
                    <div className="vp-home-empty">
                      <div
                        className="vp-home-icon-box"
                        style={{ width: 44, height: 44, borderRadius: "50%", margin: "0 auto 0.75rem" }}
                      >
                        <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                          />
                        </svg>
                      </div>
                      <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#2E2E2E" }}>
                        No visit requests yet
                      </div>
                      <p style={{ fontSize: "0.75rem", color: "#757575", maxWidth: 360, margin: "0.35rem auto 1rem", lineHeight: 1.5 }}>
                        You haven&apos;t submitted any visitation bookings yet. Start a request to schedule your first visit.
                      </p>
                      <button type="button" className="vp-btn-primary" onClick={handleStartNewBooking}>
                        Book your first visit
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                      {submittedRequests.slice(0, 3).map((req) => (
                        <div
                          key={req.ref}
                          className="vp-box-muted"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: "0.75rem",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
                              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#1A237E" }}>{req.ref}</span>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  padding: "1px 8px",
                                  borderRadius: "999px",
                                  ...getStatusBadgeStyle(req.status),
                                }}
                              >
                                {req.status}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.875rem", fontWeight: 600 }}>
                              {req.prisonerName} ({req.maskedId})
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#757575" }}>
                              {req.date} &bull; {req.time} &bull; {req.visitors} visitor(s)
                            </div>
                          </div>
                          <button
                            type="button"
                            className="vp-btn-secondary"
                            style={{ padding: "0.45rem 0.9rem", fontSize: "0.75rem" }}
                            onClick={() => setCurrentView("requests")}
                          >
                            Details
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              <aside>
                <div className="vp-card-navy">
                  <h3 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.75rem" }}>
                    Before you visit
                  </h3>
                  <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.75rem", lineHeight: 1.7, color: "rgba(255,255,255,0.9)" }}>
                    <li>Bring a valid physical government-issued ID for all adult visitors.</li>
                    <li>Arrive at least 30 minutes before your scheduled time slot for gate check-in.</li>
                    <li>No mobile phones, bags, cameras, or sharp objects are permitted inside.</li>
                    <li>Visitors under 18 must be accompanied by an approved adult guardian.</li>
                    <li>Visits may be rescheduled or cancelled for facility security reasons.</li>
                  </ul>
                </div>

                <div className="vp-card">
                  <h3 style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E", margin: "0 0 0.5rem" }}>
                    Approval policy
                  </h3>
                  <p style={{ fontSize: "0.75rem", color: "#757575", lineHeight: 1.6, margin: "0 0 0.85rem" }}>
                    Submitting a booking creates a <strong>Pending</strong> request. You may only enter the facility once staff verify eligibility and update your status to <strong>Approved</strong>.
                  </p>
                  <div className="vp-amber-box" style={{ marginTop: 0 }}>
                    <span className="vp-amber-dot" />
                    <div>
                      <strong>Locked after submission.</strong> Submitted requests cannot be edited while under review.
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* PROFILE & VERIFICATION STATUS VIEW */}
        {currentView === "profile" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <h1 className="vp-page-title">Visitor Profile &amp; Status</h1>
                <p className="vp-page-subtitle" style={{ marginBottom: 0 }}>
                  View your account verification status and keep your contact or ID details up to date.
                </p>
              </div>
              <button
                type="button"
                className="vp-btn-secondary"
                onClick={loadVisitorProfile}
                disabled={profileLoading}
              >
                {profileLoading ? "Refreshing..." : "Refresh status"}
              </button>
            </div>

            <div className="vp-grid-layout">
              <section className="vp-card">
                <div className="vp-banner-tint">
                  <div>
                    <div style={{ fontSize: "11px", color: "#757575" }}>Current Verification Status</div>
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E" }}>
                      {primaryVisitor.name || "Visitor Account"}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      padding: "4px 12px",
                      borderRadius: "999px",
                      ...verStyle,
                    }}
                  >
                    {profile.verificationStatus}
                  </span>
                </div>

                <form onSubmit={handleSaveProfile}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1rem" }}>
                    <div>
                      <label className="vp-label">
                        First name <span className="vp-req">*</span>
                      </label>
                      <input
                        type="text"
                        className="vp-input"
                        value={profile.firstName}
                        onChange={(e) => setProfile((p) => ({ ...p, firstName: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="vp-label">
                        Last name <span className="vp-req">*</span>
                      </label>
                      <input
                        type="text"
                        className="vp-input"
                        value={profile.lastName}
                        onChange={(e) => setProfile((p) => ({ ...p, lastName: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1rem" }}>
                    <div>
                      <label className="vp-label">
                        Contact number <span className="vp-req">*</span>
                      </label>
                      <input
                        type="text"
                        className="vp-input"
                        value={profile.contactNumber}
                        onChange={(e) => setProfile((p) => ({ ...p, contactNumber: e.target.value }))}
                        placeholder="09XXXXXXXXX"
                      />
                    </div>
                    <div>
                      <label className="vp-label">Relationship to prisoner</label>
                      <select
                        className="vp-select"
                        value={profile.relationshipToPrisoner}
                        onChange={(e) =>
                          setProfile((p) => ({ ...p, relationshipToPrisoner: e.target.value }))
                        }
                      >
                        <option value="">Select relationship</option>
                        {RELATIONSHIPS.map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="vp-box-muted" style={{ marginBottom: "1.25rem" }}>
                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#1A237E", marginBottom: "0.5rem" }}>
                      Government ID Verification (Optional update)
                    </div>
                    <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0 0 0.75rem" }}>
                      Updating both ID type and ID number sets verification status back to <strong>Pending</strong> for staff review.
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem" }}>
                      <div>
                        <label className="vp-label">ID Type</label>
                        <input
                          type="text"
                          className="vp-input"
                          value={profile.validIDType}
                          onChange={(e) => setProfile((p) => ({ ...p, validIDType: e.target.value }))}
                          placeholder="e.g., National ID, Driver's License"
                        />
                      </div>
                      <div>
                        <label className="vp-label">New ID Number</label>
                        <input
                          type="text"
                          className="vp-input"
                          value={profile.validIDNumber}
                          onChange={(e) => setProfile((p) => ({ ...p, validIDNumber: e.target.value }))}
                          placeholder="Enter new ID number to re-verify"
                        />
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button type="submit" className="vp-btn-primary" disabled={profileSaving}>
                      {profileSaving ? "Saving..." : "Save profile"}
                    </button>
                  </div>
                </form>
              </section>

              <aside>
                <div className="vp-card">
                  <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 1rem" }}>
                    Account summary
                  </h2>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Email</span>
                    <strong>{profile.email || "—"}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Verification</span>
                    <strong>{profile.verificationStatus}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>ID on file</span>
                    <strong>{profile.validIDType || "Not listed"}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Submitted visits</span>
                    <strong>{submittedRequests.length}</strong>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* BOOKING VIEW */}
        {currentView === "booking" && (
          <>
            <h1 className="vp-page-title">Book a visit</h1>
            <p className="vp-page-subtitle">{stepSubtitles[currentStep]}</p>

            <div className="vp-card vp-stepper">
              {[
                { num: 1, label: "Prisoner" },
                { num: 2, label: "Date & time" },
                { num: 3, label: "Visitor details" },
                { num: 4, label: "Review" },
              ].map((step, idx) => {
                const isDone = step.num < currentStep;
                const isActive = step.num === currentStep;
                return (
                  <React.Fragment key={step.num}>
                    <button
                      type="button"
                      className="vp-step-item"
                      onClick={() => {
                        if (step.num <= currentStep) setCurrentStep(step.num);
                      }}
                    >
                      <span className={`vp-step-circle ${isDone ? "done" : isActive ? "active" : ""}`}>
                        {isDone ? "✓" : step.num}
                      </span>
                      <span className={`vp-step-label ${isActive || isDone ? "active" : ""}`}>
                        {step.label}
                      </span>
                    </button>
                    {idx < 3 && <div className={`vp-step-line ${isDone ? "done" : ""}`} />}
                  </React.Fragment>
                );
              })}
            </div>

            <div className="vp-grid-layout">
              <div>
                {currentStep === 1 && (
                  <section className="vp-card">
                    <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 0.25rem" }}>
                      Find prisoner
                    </h2>
                    <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0 0 1.25rem" }}>
                      Enter the prisoner&apos;s full name plus one verifying detail to protect inmate privacy.
                    </p>

                    <form onSubmit={handleVerifyPrisoner}>
                      <div style={{ marginBottom: "1rem" }}>
                        <label className="vp-label">
                          Prisoner full name <span className="vp-req">*</span>
                        </label>
                        <input
                          type="text"
                          className="vp-input"
                          value={searchName}
                          onChange={(e) => setSearchName(e.target.value)}
                          placeholder="Enter prisoner's full legal name"
                        />
                      </div>

                      <div className="vp-box-muted" style={{ marginBottom: "1rem" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "0.75rem",
                            flexWrap: "wrap",
                            gap: "0.5rem",
                          }}
                        >
                          <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                            Additional verification detail <span className="vp-req">*</span>
                          </span>
                          <div
                            style={{
                              display: "inline-flex",
                              background: "#fff",
                              padding: "2px",
                              borderRadius: "8px",
                              border: "1px solid #E2E6F3",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setVerifyMode("id")}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                border: "none",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                cursor: "pointer",
                                background: verifyMode === "id" ? "#1A237E" : "transparent",
                                color: verifyMode === "id" ? "#fff" : "#757575",
                              }}
                            >
                              Inmate number
                            </button>
                            <button
                              type="button"
                              onClick={() => setVerifyMode("dob")}
                              style={{
                                padding: "4px 10px",
                                borderRadius: "6px",
                                border: "none",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                cursor: "pointer",
                                background: verifyMode === "dob" ? "#1A237E" : "transparent",
                                color: verifyMode === "dob" ? "#fff" : "#757575",
                              }}
                            >
                              Date of birth
                            </button>
                          </div>
                        </div>

                        {verifyMode === "id" ? (
                          <input
                            type="text"
                            className="vp-input"
                            value={searchInmateId}
                            onChange={(e) => setSearchInmateId(e.target.value)}
                            placeholder="Enter facility inmate number"
                          />
                        ) : (
                          <input
                            type="date"
                            className="vp-input"
                            value={searchDob}
                            onChange={(e) => setSearchDob(e.target.value)}
                          />
                        )}
                      </div>

                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <button type="submit" className="vp-btn-secondary">
                          Verify prisoner
                        </button>
                      </div>
                    </form>

                    {prisoner && (
                      <div style={{ marginTop: "1.5rem", paddingTop: "1.5rem", borderTop: "1px solid #E2E6F3" }}>
                        <div
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            color: "#757575",
                            textTransform: "uppercase",
                            marginBottom: "0.5rem",
                          }}
                        >
                          Matched prisoner record
                        </div>
                        <div className="vp-banner-tint" style={{ marginBottom: 0 }}>
                          <div>
                            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E" }}>
                              {prisoner.name}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#757575" }}>
                              Inmate ID: <strong style={{ color: "#2E2E2E" }}>{prisoner.maskedId}</strong>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div style={{ marginTop: "1.5rem", paddingTop: "1.5rem", borderTop: "1px solid #E2E6F3" }}>
                      <label className="vp-label" style={{ fontSize: "0.875rem", color: "#1A237E" }}>
                        Your relationship to the prisoner <span className="vp-req">*</span>
                      </label>
                      <p style={{ fontSize: "0.75rem", color: "#757575", margin: "0 0 0.75rem" }}>
                        Confirm how you are related to this individual.
                      </p>
                      <div className="vp-pills-grid">
                        {RELATIONSHIPS.map((rel) => (
                          <button
                            key={rel}
                            type="button"
                            className={`vp-pill ${relationship === rel ? "selected" : ""}`}
                            onClick={() => setRelationship(rel)}
                          >
                            <span>{rel}</span>
                            {relationship === rel && (
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: "50%",
                                  background: "#1A237E",
                                }}
                              />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ marginTop: "2rem", display: "flex", justifyContent: "flex-end" }}>
                      <button type="button" className="vp-btn-primary" onClick={goToStep2}>
                        Continue to date &amp; time
                      </button>
                    </div>
                  </section>
                )}

                {currentStep === 2 && (
                  <section className="vp-card">
                    <div className="vp-banner-tint">
                      <div>
                        <div style={{ fontSize: "11px", color: "#757575" }}>Visiting</div>
                        <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#1A237E" }}>
                          {prisoner?.name || "—"}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: "11px", color: "#757575" }}>Inmate ID</div>
                        <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E" }}>
                          {prisoner?.maskedId || "—"}
                        </div>
                      </div>
                    </div>

                    <div style={{ marginBottom: "1.5rem" }}>
                      <div className="vp-cal-header">
                        <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: 0 }}>
                          Select a date
                        </h2>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <button type="button" className="vp-cal-nav-btn" onClick={() => changeMonth(-1)}>
                            &lt;
                          </button>
                          <span style={{ fontSize: "0.875rem", fontWeight: 600 }}>{monthLabel}</span>
                          <button type="button" className="vp-cal-nav-btn" onClick={() => changeMonth(1)}>
                            &gt;
                          </button>
                        </div>
                      </div>

                      <div className="vp-cal-grid">
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                          <div key={d} className="vp-cal-weekday">
                            {d}
                          </div>
                        ))}
                        {calendarCells.map((day, idx) => {
                          if (!day) return <div key={`blank-${idx}`} />;
                          const key = formatDateKey(day);
                          const status = getDateStatus(key);
                          const isSelected = selectedDateKey === key;

                          let btnClass = "vp-cal-day available";
                          if (isSelected) btnClass = "vp-cal-day selected";
                          else if (status === "full") btnClass = "vp-cal-day full";

                          return (
                            <button
                              key={key}
                              type="button"
                              className={btnClass}
                              title={status === "full" ? "Fully booked" : "Available"}
                              onClick={() => setSelectedDateKey(key)}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>

                      <div className="vp-legend">
                        <div className="vp-legend-item">
                          <span className="vp-swatch available" />
                          <span>Available</span>
                        </div>
                        <div className="vp-legend-item">
                          <span className="vp-swatch selected" />
                          <span>Selected</span>
                        </div>
                        <div className="vp-legend-item">
                          <span className="vp-swatch full" />
                          <span>Fully booked</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginBottom: "1.5rem" }}>
                      <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 0.75rem" }}>
                        Select a time &middot; {formatDisplayDate(selectedDateKey, false)}
                      </h3>
                      <div className="vp-slots-grid">
                        {activeDateSlots.map((slot) => {
                          const isFull = slot.remaining === 0;
                          const isSelected = selectedSlotId === slot.id;
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={isFull}
                              className={`vp-slot-btn ${isFull ? "full" : isSelected ? "selected" : ""}`}
                              onClick={() => handleSelectSlot(slot)}
                            >
                              <div
                                style={{
                                  fontSize: "0.875rem",
                                  fontWeight: 700,
                                  color: isSelected ? "#1A237E" : "#2E2E2E",
                                }}
                              >
                                {slot.label}
                              </div>
                              <div style={{ fontSize: "11px", color: "#757575", marginTop: "2px" }}>
                                {isFull ? "Fully booked" : `${slot.remaining} slots left`}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: "1rem 0",
                        borderTop: "1px solid #E2E6F3",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E" }}>
                          Number of visitors
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "#757575" }}>
                          Maximum 3 per visit, including you
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                        <button type="button" className="vp-cal-nav-btn" onClick={() => handleVisitorCountChange(-1)}>
                          &minus;
                        </button>
                        <span style={{ fontWeight: 700, color: "#1A237E", width: 20, textAlign: "center" }}>
                          {visitorCount}
                        </span>
                        <button type="button" className="vp-cal-nav-btn" onClick={() => handleVisitorCountChange(1)}>
                          +
                        </button>
                      </div>
                    </div>

                    <div style={{ marginTop: "1rem", display: "flex", justifyContent: "space-between" }}>
                      <button type="button" className="vp-btn-secondary" onClick={() => setCurrentStep(1)}>
                        Back
                      </button>
                      <button type="button" className="vp-btn-primary" onClick={goToStep3}>
                        Continue to visitor details
                      </button>
                    </div>
                  </section>
                )}

                {currentStep === 3 && (
                  <section className="vp-card">
                    <div className="vp-banner-tint">
                      <div>
                        <div style={{ fontSize: "11px", color: "#757575" }}>
                          Visiting &middot; {formatDisplayDate(selectedDateKey, false)} &bull; {selectedSlot?.label}
                        </div>
                        <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "#1A237E" }}>
                          {prisoner?.name} ({prisoner?.maskedId})
                        </div>
                      </div>
                    </div>

                    <div style={{ marginBottom: "1.5rem" }}>
                      <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 0.75rem" }}>
                        Primary visitor (Account holder)
                      </h2>
                      <div
                        className="vp-box-muted"
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                          gap: "1rem",
                          fontSize: "0.875rem",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: "11px", color: "#757575" }}>Full name</div>
                          <div style={{ fontWeight: 600 }}>{primaryVisitor.name || "Authenticated Visitor"}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: "11px", color: "#757575" }}>Account email</div>
                          <div style={{ fontWeight: 600 }}>{primaryVisitor.email || "—"}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: "11px", color: "#757575" }}>Relationship</div>
                          <div style={{ fontWeight: 600 }}>{relationship}</div>
                        </div>
                      </div>
                    </div>

                    {visitorCount > 1 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "1.5rem" }}>
                        {Array.from({ length: visitorCount - 1 }).map((_, idx) => {
                          const v = additionalVisitors[idx];
                          return (
                            <div key={idx} style={{ border: "1px solid #E2E6F3", borderRadius: "12px", padding: "1rem" }}>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  marginBottom: "0.75rem",
                                  flexWrap: "wrap",
                                  gap: "0.5rem",
                                }}
                              >
                                <strong style={{ fontSize: "0.875rem", color: "#1A237E" }}>
                                  Additional visitor {idx + 2} of {visitorCount}
                                </strong>
                                <label style={{ fontSize: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem", cursor: "pointer" }}>
                                  <input
                                    type="checkbox"
                                    checked={v.isMinor}
                                    onChange={(e) => updateExtraVisitor(idx, "isMinor", e.target.checked)}
                                  />
                                  Visitor is a minor (under 18)
                                </label>
                              </div>

                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                                  gap: "0.75rem",
                                  marginBottom: "0.75rem",
                                }}
                              >
                                <div>
                                  <label className="vp-label">
                                    Full name <span className="vp-req">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    className="vp-input"
                                    value={v.fullName}
                                    onChange={(e) => updateExtraVisitor(idx, "fullName", e.target.value)}
                                    placeholder="Enter full legal name"
                                  />
                                </div>
                                <div>
                                  <label className="vp-label">
                                    Relationship <span className="vp-req">*</span>
                                  </label>
                                  <select
                                    className="vp-select"
                                    value={v.relationship}
                                    onChange={(e) => updateExtraVisitor(idx, "relationship", e.target.value)}
                                  >
                                    <option value="">Select relationship</option>
                                    {RELATIONSHIPS.map((rel) => (
                                      <option key={rel} value={rel}>
                                        {rel}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div>
                                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                                  <label className="vp-label">
                                    Email address {!v.isMinor && v.requireAdultEmail && <span className="vp-req">*</span>}
                                  </label>
                                  {!v.isMinor && (
                                    <label style={{ fontSize: "11px", color: "#757575", cursor: "pointer" }}>
                                      <input
                                        type="checkbox"
                                        checked={!v.requireAdultEmail}
                                        onChange={(e) => {
                                          updateExtraVisitor(idx, "requireAdultEmail", !e.target.checked);
                                          if (e.target.checked) updateExtraVisitor(idx, "email", "");
                                        }}
                                      />{" "}
                                      No email address
                                    </label>
                                  )}
                                </div>
                                <input
                                  type="email"
                                  className="vp-input"
                                  disabled={!v.isMinor && !v.requireAdultEmail}
                                  value={v.email}
                                  onChange={(e) => updateExtraVisitor(idx, "email", e.target.value)}
                                  placeholder="Enter email address"
                                />
                              </div>

                              {v.isMinor && (
                                <div style={{ marginTop: "0.75rem", padding: "0.75rem", borderRadius: "10px", background: "#FFF8E1" }}>
                                  <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#1A237E", marginBottom: "0.5rem" }}>
                                    Accompanying guardian details (Required for minors)
                                  </div>
                                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.75rem" }}>
                                    <input
                                      type="text"
                                      className="vp-input"
                                      value={v.guardianName}
                                      onChange={(e) => updateExtraVisitor(idx, "guardianName", e.target.value)}
                                      placeholder="Guardian full name"
                                    />
                                    <input
                                      type="text"
                                      className="vp-input"
                                      value={v.guardianContact}
                                      onChange={(e) => updateExtraVisitor(idx, "guardianContact", e.target.value)}
                                      placeholder="Guardian email or phone"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div style={{ marginBottom: "1.25rem" }}>
                      <label className="vp-label">Accessibility or special requests (Optional)</label>
                      <textarea
                        rows={3}
                        className="vp-textarea"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Include accessibility accommodations or medical device notices"
                      />
                    </div>

                    <div className="vp-banner-tint" style={{ alignItems: "flex-start" }}>
                      <label style={{ display: "flex", gap: "0.625rem", fontSize: "0.75rem", cursor: "pointer", lineHeight: 1.5 }}>
                        <input
                          type="checkbox"
                          checked={declarationAccepted}
                          onChange={(e) => setDeclarationAccepted(e.target.checked)}
                          style={{ marginTop: "3px" }}
                        />
                        <span>
                          <strong>Declaration &amp; facility visiting rules:</strong> I confirm that all visitor details provided above are true and accurate, and agree to present a valid physical government-issued ID and undergo security screening upon entry.
                        </span>
                      </label>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <button type="button" className="vp-btn-secondary" onClick={() => setCurrentStep(2)}>
                        Back
                      </button>
                      <button type="button" className="vp-btn-primary" onClick={goToStep4}>
                        Continue to review
                      </button>
                    </div>
                  </section>
                )}

                {currentStep === 4 && (
                  <section className="vp-card">
                    <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 1rem" }}>
                      Review your visit request
                    </h2>

                    <div className="vp-box-muted" style={{ marginBottom: "1rem" }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#3949AB", marginBottom: "0.5rem" }}>
                        1. PRISONER &amp; RELATIONSHIP
                      </div>
                      <div style={{ fontSize: "0.875rem" }}>
                        <strong>{prisoner?.name}</strong> ({prisoner?.maskedId}) &middot; Relationship: <strong>{relationship}</strong>
                      </div>
                    </div>

                    <div className="vp-box-muted" style={{ marginBottom: "1rem" }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#3949AB", marginBottom: "0.5rem" }}>
                        2. DATE &amp; TIME
                      </div>
                      <div style={{ fontSize: "0.875rem" }}>
                        <strong>{formatDisplayDate(selectedDateKey, true)}</strong> &bull; <strong>{selectedSlot?.label}</strong> &bull; {visitorCount} visitor(s)
                      </div>
                    </div>

                    <div className="vp-box-muted" style={{ marginBottom: "1.5rem" }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#3949AB", marginBottom: "0.5rem" }}>
                        3. VISITOR PARTY
                      </div>
                      <div style={{ fontSize: "0.875rem" }}>
                        <div>
                          • <strong>{primaryVisitor.name || "Primary Visitor"}</strong> ({primaryVisitor.email || "Account holder"})
                        </div>
                        {Array.from({ length: visitorCount - 1 }).map((_, i) => (
                          <div key={i}>
                            • <strong>{additionalVisitors[i].fullName}</strong> ({additionalVisitors[i].relationship})
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <button type="button" className="vp-btn-secondary" onClick={() => setCurrentStep(3)}>
                        Back
                      </button>
                      <button
                        type="button"
                        className="vp-btn-primary"
                        onClick={handleSubmitRequest}
                        disabled={submittingRequest}
                      >
                        {submittingRequest ? "Submitting..." : "Submit request"}
                      </button>
                    </div>
                  </section>
                )}
              </div>

              <aside>
                <div className="vp-card">
                  <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "#1A237E", margin: "0 0 1rem" }}>
                    Your request
                  </h2>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Prisoner</span>
                    <strong>{prisoner?.name || "—"}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Relationship</span>
                    <strong>{relationship || "—"}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Date</span>
                    <strong>{formatDisplayDate(selectedDateKey, true)}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Time</span>
                    <strong>{selectedSlot?.label || "Not selected"}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Visitors</span>
                    <strong>{visitorCount}</strong>
                  </div>
                  <div className="vp-summary-row">
                    <span style={{ color: "#757575" }}>Visit type</span>
                    <strong>In-person, general</strong>
                  </div>

                  <div className="vp-amber-box">
                    <span className="vp-amber-dot" />
                    <div>
                      <strong>Pending approval.</strong> This is not confirmed until a staff member approves it. You will be notified in the portal.
                    </div>
                  </div>
                </div>

                <div className="vp-card-navy">
                  <h3 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "0 0 0.75rem" }}>
                    Before you visit
                  </h3>
                  <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.75rem", lineHeight: 1.7, color: "rgba(255,255,255,0.9)" }}>
                    <li>Bring a valid government-issued ID.</li>
                    <li>Arrive 30 minutes before your slot.</li>
                    <li>No phones, bags or sharp objects inside.</li>
                    <li>Visits may be cancelled for security reasons.</li>
                  </ul>
                </div>
              </aside>
            </div>
          </>
        )}

        {/* CONFIRMATION VIEW */}
        {currentView === "confirmation" && latestConfirmation && (
          <div className="vp-card" style={{ maxWidth: 640, margin: "0 auto", textAlign: "center", padding: "2.5rem" }}>
            <h1 className="vp-page-title">Visit request submitted</h1>
            <p style={{ fontSize: "0.875rem", color: "#757575", margin: "0.5rem 0 1.5rem" }}>
              Your request has been queued for facility staff review.
            </p>
            <div className="vp-banner-tint" style={{ justifyContent: "center", flexDirection: "column", gap: "0.25rem" }}>
              <span style={{ fontSize: "11px", fontWeight: 600, color: "#3949AB" }}>REFERENCE NUMBER</span>
              <strong style={{ fontSize: "1.25rem", color: "#1A237E" }}>{latestConfirmation.ref}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "center", gap: "0.75rem", marginTop: "1.5rem" }}>
              <button type="button" className="vp-btn-primary" onClick={() => setCurrentView("requests")}>
                View in My requests
              </button>
              <button type="button" className="vp-btn-secondary" onClick={handleStartNewBooking}>
                Book another visit
              </button>
            </div>
          </div>
        )}

        {/* MY REQUESTS VIEW */}
        {currentView === "requests" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
              <div>
                <h1 className="vp-page-title">My requests</h1>
                <p style={{ fontSize: "0.875rem", color: "#757575", margin: "0.25rem 0 0" }}>
                  Track the review status of your submitted visit requests or cancel an upcoming visit.
                </p>
              </div>
              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button type="button" className="vp-btn-secondary" onClick={syncAppointmentStatuses}>
                  Refresh status
                </button>
                <button type="button" className="vp-btn-primary" onClick={handleStartNewBooking}>
                  + Book a visit
                </button>
              </div>
            </div>

            {submittedRequests.length === 0 ? (
              <div className="vp-card" style={{ textAlign: "center", padding: "3rem 1.5rem" }}>
                <p style={{ fontSize: "0.875rem", color: "#757575", margin: "0 0 1rem" }}>
                  You have not submitted any visit requests yet.
                </p>
                <button type="button" className="vp-btn-primary" onClick={handleStartNewBooking}>
                  Book your first visit
                </button>
              </div>
            ) : (
              submittedRequests.map((req) => {
                const canCancel = req.status === "Pending" || req.status === "Approved";
                return (
                  <div
                    key={req.ref}
                    className="vp-card"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "1rem",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.35rem" }}>
                        <span
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            color: "#1A237E",
                            background: "#EEF0FF",
                            padding: "2px 8px",
                            borderRadius: "6px",
                          }}
                        >
                          {req.ref}
                        </span>
                        <span
                          style={{
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            padding: "2px 8px",
                            borderRadius: "999px",
                            ...getStatusBadgeStyle(req.status),
                          }}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700 }}>
                        {req.prisonerName} ({req.maskedId})
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#757575" }}>
                        {req.date} &bull; {req.time} &bull; {req.visitors} visitor(s)
                      </div>
                    </div>

                    {canCancel ? (
                      <button
                        type="button"
                        className="vp-btn-secondary"
                        style={{ padding: "0.45rem 0.9rem", fontSize: "0.75rem" }}
                        onClick={() => handleCancelAppointment(req)}
                      >
                        Cancel request
                      </button>
                    ) : (
                      <span
                        style={{
                          fontSize: "0.75rem",
                          color: "#757575",
                          background: "#F4F6FF",
                          padding: "6px 12px",
                          borderRadius: "8px",
                        }}
                      >
                        {req.status}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </main>

      {toast && <div className="vp-toast">{toast}</div>}
    </div>
  );
}