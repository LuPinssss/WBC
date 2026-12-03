import { useMemo, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Clock,
  LogIn,
  LogOut,
  Eye,
  X,
  Calendar as CalendarIcon,
  RefreshCw,
} from "lucide-react";
import {
  MAX_VISITORS_PER_BOOKING,
  getSlotRuleForTime,
  useVisitations,
} from "../../data/VisitationContext";
import { getPhilippineDateIso } from "../../../constants/visitationSlots";
import { SkeletonBlock, StatCardsSkeleton, TableSkeleton } from "../../components/Skeleton";

const TABS = [
  { id: "requests", label: "Appointment Requests" },
  { id: "checkin", label: "Check-In / Check-Out" },
  { id: "calendar", label: "Appointment Calendar" },
  { id: "history", label: "All & History" },
];

function getMonthDays(yearMonthStr) {
  const [yStr, mStr] = String(yearMonthStr).split("-");
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  if (Number.isNaN(year) || Number.isNaN(monthIndex)) return [];
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ day: d, iso: `${year}-${mm}-${dd}` });
  }
  return cells;
}

export default function VisitationManagement() {
  const {
    appointments,
    getSlotSummaryForDate,
    refreshAppointments,
    loading,
    busyId,
    error,
    decideAppointment,
    checkInAppointment,
    checkOutAppointment,
  } = useVisitations();

  const todayIso = getPhilippineDateIso();
  const [activeTab, setActiveTab] = useState("requests");
  const [statusFilter, setStatusFilter] = useState("All");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(todayIso.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedAppt, setSelectedAppt] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [formError, setFormError] = useState("");

  const activeQuotaDate = activeTab === "calendar" ? selectedDate : todayIso;
  const dateSlotSummary = useMemo(
    () => getSlotSummaryForDate(activeQuotaDate),
    [getSlotSummaryForDate, activeQuotaDate]
  );

  function openDateInCalendar(dateStr) {
    const clean = String(dateStr || "").slice(0, 10);
    if (!clean) return;
    setSelectedDate(clean);
    setCalendarMonth(clean.slice(0, 7));
    setActiveTab("calendar");
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments.filter((a) => {
      const st = String(a.status || "").toLowerCase();

      if (activeTab === "requests" && st !== "pending") return false;
      if (activeTab === "checkin" && !["approved", "checkedin"].includes(st)) return false;

      const matchesStatus = statusFilter === "All" || st === statusFilter.toLowerCase();
      const period = a.slotRule?.period || getSlotRuleForTime(a.startTime).period;
      const matchesPeriod = periodFilter === "All" || period === periodFilter;
      const matchesQuery =
        !q ||
        `${a.visitorName} ${a.prisonerName} ${a.purpose || ""} #${a.appointmentID}`
          .toLowerCase()
          .includes(q);

      return matchesStatus && matchesPeriod && matchesQuery;
    });
  }, [appointments, activeTab, statusFilter, periodFilter, search]);

  const countsByDate = useMemo(() => {
    const map = new Map();
    appointments.forEach((a) => {
      const d = String(a.appointmentDate || "").slice(0, 10);
      if (!d) return;
      map.set(d, (map.get(d) || 0) + 1);
    });
    return map;
  }, [appointments]);

  const monthCells = useMemo(() => getMonthDays(calendarMonth), [calendarMonth]);

  const appointmentsOnSelectedDate = useMemo(
    () =>
      appointments.filter(
        (a) => String(a.appointmentDate || "").slice(0, 10) === selectedDate
      ),
    [appointments, selectedDate]
  );

  function openRejectModal(appt) {
    setRejectTarget(appt);
    setRejectReason("");
    setFormError("");
  }

  async function handleConfirmReject(e) {
    e.preventDefault();
    if (!rejectReason.trim()) {
      setFormError(
        "Please enter a rejection reason so visitors and auditors see why it was declined."
      );
      return;
    }
    const res = await decideAppointment(rejectTarget.id, "Rejected", rejectReason.trim());
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    setRejectTarget(null);
    setRejectReason("");
  }

  function renderStatusBadge(status) {
    const st = String(status || "").toLowerCase();
    const cls =
      st === "rejected" || st === "cancelled"
        ? "e-badge-danger"
        : st === "approved" || st === "completed"
        ? "e-badge-success"
        : "e-badge-warn";
    return <span className={`e-badge ${cls}`}>{status}</span>;
  }

  function renderRowActions(a) {
    const st = String(a.status || "").toLowerCase();
    const isPending = st === "pending";
    const isApproved = st === "approved";
    const isCheckedIn = st === "checkedin";
    const isBusy = busyId === a.id;

    return (
      <div className="e-row-actions">
        <button
          type="button"
          className="e-btn e-btn-outline"
          onClick={() => setSelectedAppt(a)}
        >
          <Eye size={14} /> Details
        </button>

        {isPending && (
          <>
            <button
              type="button"
              className="e-btn e-btn-primary"
              disabled={isBusy}
              onClick={() => decideAppointment(a.id, "Approved")}
            >
              <CheckCircle2 size={14} /> Approve
            </button>
            <button
              type="button"
              className="e-btn e-btn-danger"
              disabled={isBusy}
              onClick={() => openRejectModal(a)}
            >
              <XCircle size={14} /> Reject
            </button>
          </>
        )}

        {isApproved && (
          <button
            type="button"
            className="e-btn e-btn-primary"
            disabled={isBusy}
            onClick={() => checkInAppointment(a.id)}
          >
            <LogIn size={14} /> Check In
          </button>
        )}

        {isCheckedIn && (
          <button
            type="button"
            className="e-btn e-btn-outline"
            disabled={isBusy}
            onClick={() => checkOutAppointment(a.id)}
          >
            <LogOut size={14} /> Check Out
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="e-page">
      <header className="e-head-row">
        <div>
          <h1>Visitation Management</h1>
          <p>
            Review visitor bookings, inspect slot caps on any date, manage check-in/out,
            and review visit history.
          </p>
        </div>
        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() => refreshAppointments()}
          >
            <RefreshCw size={15} /> Sync Bookings
          </button>
        </div>
      </header>

      <section
        className="e-summary"
        aria-label={`Time-window slot rules for ${activeQuotaDate}`}
        style={{
          marginBottom: "16px",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
        }}
      >
        {loading && appointments.length === 0 ? (
          <StatCardsSkeleton count={5} />
        ) : (
          dateSlotSummary.map((w) => (
            <div className="e-stat" key={w.id}>
              <div className="e-stat-top">
                <div className="e-stat-value" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {w.remaining}/{w.maxSlots}
                </div>
                <span className="e-badge e-badge-info">{w.period}</span>
              </div>
              <div className="e-stat-label">{w.label}</div>
              <div className="e-stat-note">
                {w.used} booked on {activeQuotaDate} • Cap {w.maxSlots} slots
              </div>
            </div>
          ))
        )}
      </section>

      {error && (
        <div className="e-alert-box is-danger" role="alert">
          <ShieldAlert size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
          {error}
        </div>
      )}

      <div className="e-tabs" role="tablist" aria-label="Visitation sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`e-tab-btn ${activeTab === t.id ? "is-active" : ""}`}
            onClick={() => {
              setActiveTab(t.id);
              setStatusFilter("All");
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "calendar" ? (
        <div className="e-detail-grid" style={{ marginTop: 12 }}>
          <section className="e-card">
            <div className="e-head-row" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>
                <CalendarIcon size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Synced Booking Calendar
              </h2>
              <input
                type="month"
                className="e-input"
                aria-label="Select month"
                value={calendarMonth}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  if (!nextMonth) return;
                  setCalendarMonth(nextMonth);
                  setSelectedDate(`${nextMonth}-01`);
                }}
                style={{ maxWidth: 170 }}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7, 1fr)",
                gap: 6,
                textAlign: "center",
                fontSize: 12,
              }}
            >
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((dow) => (
                <div key={dow} className="e-soft" style={{ fontWeight: 600, padding: "4px 0" }}>
                  {dow}
                </div>
              ))}

              {monthCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const count = countsByDate.get(cell.iso) || 0;
                const isSelected = selectedDate === cell.iso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    style={{
                      padding: "8px 4px",
                      borderRadius: 8,
                      border: isSelected
                        ? "2px solid var(--e-indigo)"
                        : "1px solid var(--e-border)",
                      background: isSelected ? "var(--e-bg)" : "var(--e-surface)",
                      fontFamily: "inherit",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontWeight: isSelected ? 700 : 500 }}>{cell.day}</div>
                    <div className="e-soft" style={{ fontSize: 11 }}>
                      {count > 0 ? `${count} visit${count > 1 ? "s" : ""}` : "—"}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="e-card">
            <h2 style={{ marginTop: 0 }}>Bookings & Slot Capacity on {selectedDate}</h2>
            <p className="e-soft" style={{ marginTop: 0 }}>
              Reflects visitor bookings stored in the database for {selectedDate}.
            </p>
            {loading && appointments.length === 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <SkeletonBlock width="100%" height="56px" radius="10px" />
                <SkeletonBlock width="100%" height="56px" radius="10px" />
                <SkeletonBlock width="100%" height="56px" radius="10px" />
              </div>
            ) : appointmentsOnSelectedDate.length === 0 ? (
              <p className="e-empty">No appointments scheduled on {selectedDate}.</p>
            ) : (
              <ul className="e-list">
                {appointmentsOnSelectedDate.map((a) => (
                  <li
                    key={a.id}
                    style={{ padding: "10px 0", borderBottom: "1px solid var(--e-border)" }}
                  >
                    <div className="e-head-row" style={{ marginBottom: 6 }}>
                      <div>
                        <strong>#{a.appointmentID}</strong> • {a.visitorName} → {a.prisonerName}
                        <div className="e-soft">
                          {a.startTime} - {a.endTime} • {a.visitorCount}/{MAX_VISITORS_PER_BOOKING}{" "}
                          visitors • {a.purpose || "No purpose"}
                        </div>
                      </div>
                      {renderStatusBadge(a.status)}
                    </div>
                    {renderRowActions(a)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="e-toolbar">
            <div className="e-search-box">
              <input
                type="search"
                className="e-input"
                aria-label="Search appointments"
                placeholder="Search visitor, prisoner, purpose, or #ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="e-select"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="CheckedIn">Checked In</option>
              <option value="Completed">Completed</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <select
              className="e-select"
              aria-label="Filter by time of day"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
            >
              <option value="All">All Times</option>
              <option value="Morning">Morning (10 cap)</option>
              <option value="Afternoon">Afternoon (6 cap)</option>
              <option value="Late Afternoon">Late Afternoon (4 cap)</option>
              <option value="Near Night">Near Night (3 cap)</option>
            </select>
          </div>

          <div className="e-table-wrap">
            <table className="e-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Visitor</th>
                  <th>Prisoner</th>
                  <th>Date & Slot</th>
                  <th>Status</th>
                  <th>Rejection / Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && appointments.length === 0 ? (
                  <TableSkeleton rows={6} cols={7} />
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="e-empty">
                        No visitation appointments match the current tab or filter.
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((a) => {
                    const isRejected = String(a.status || "").toLowerCase() === "rejected";
                    const dateStr = String(a.appointmentDate || "").slice(0, 10);
                    return (
                      <tr key={a.id}>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>#{a.appointmentID}</td>
                        <td>
                          <strong>{a.visitorName}</strong>
                          <div className="e-soft">{a.visitorStatus}</div>
                        </td>
                        <td>
                          <strong>{a.prisonerName}</strong>
                          <div className="e-soft">{a.prisonerStatus}</div>
                        </td>
                        <td>
                          {dateStr ? (
                            <button
                              type="button"
                              className="e-link-btn"
                              onClick={() => openDateInCalendar(dateStr)}
                              title="View date in synced calendar and check slot caps"
                            >
                              {dateStr}
                            </button>
                          ) : (
                            <div>—</div>
                          )}
                          <div className="e-soft">
                            <Clock size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                            {a.startTime} - {a.endTime}
                          </div>
                        </td>
                        <td>{renderStatusBadge(a.status)}</td>
                        <td>
                          {isRejected && a.rejection ? (
                            <div>
                              <div>
                                <strong>Reason:</strong> {a.rejection.reason}
                              </div>
                              <div className="e-soft">
                                Code: {a.rejection.ruleCode} • {a.rejection.source}
                              </div>
                            </div>
                          ) : (
                            <span className="e-soft">{a.purpose || "—"}</span>
                          )}
                        </td>
                        <td>{renderRowActions(a)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Appointment Details Modal (includes Visit History visitor count up to 3) */}
      {selectedAppt && (
        <div className="e-modal-backdrop" onClick={() => setSelectedAppt(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Appointment Details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Appointment #{selectedAppt.appointmentID}</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Status: {selectedAppt.status}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setSelectedAppt(null)}
              >
                <X size={18} />
              </button>
            </div>

            <dl className="e-dl" style={{ marginBottom: "16px" }}>
              <div className="e-dl-row">
                <dt>Booking Visitor</dt>
                <dd>
                  {selectedAppt.visitorName} ({selectedAppt.visitorStatus})
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Visitors on Visit (Max {MAX_VISITORS_PER_BOOKING})</dt>
                <dd>
                  <strong>
                    {selectedAppt.visitorCount} of {MAX_VISITORS_PER_BOOKING}
                  </strong>{" "}
                  (including booking visitor)
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Prisoner</dt>
                <dd>
                  {selectedAppt.prisonerName} ({selectedAppt.prisonerStatus})
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Schedule</dt>
                <dd>
                  {String(selectedAppt.appointmentDate).slice(0, 10)} •{" "}
                  {selectedAppt.startTime} - {selectedAppt.endTime}
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Purpose</dt>
                <dd>{selectedAppt.purpose || "Not specified"}</dd>
              </div>
              {selectedAppt.approvedByName && (
                <div className="e-dl-row">
                  <dt>Reviewed By</dt>
                  <dd>{selectedAppt.approvedByName}</dd>
                </div>
              )}
              {selectedAppt.checkInTime && (
                <div className="e-dl-row">
                  <dt>Actual Check-In Time</dt>
                  <dd>
                    {new Date(selectedAppt.checkInTime).toLocaleString()}
                    {selectedAppt.checkedInByName ? ` (by ${selectedAppt.checkedInByName})` : ""}
                  </dd>
                </div>
              )}
              {selectedAppt.checkOutTime && (
                <div className="e-dl-row">
                  <dt>Actual Check-Out Time</dt>
                  <dd>
                    {new Date(selectedAppt.checkOutTime).toLocaleString()}
                    {selectedAppt.checkedOutByName ? ` (by ${selectedAppt.checkedOutByName})` : ""}
                  </dd>
                </div>
              )}
              {selectedAppt.rejection && (
                <div className="e-dl-row">
                  <dt>Rejection Reason</dt>
                  <dd>{selectedAppt.rejection.reason}</dd>
                </div>
              )}
            </dl>

            <div className="e-head-actions">
              {selectedAppt.appointmentDate && (
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  onClick={() => {
                    const d = String(selectedAppt.appointmentDate).slice(0, 10);
                    setSelectedAppt(null);
                    openDateInCalendar(d);
                  }}
                >
                  View Date in Calendar
                </button>
              )}
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setSelectedAppt(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="e-modal-backdrop" onClick={() => setRejectTarget(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Reject Visitation Appointment"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Reject Appointment #{rejectTarget.appointmentID}</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Visitor: {rejectTarget.visitorName} → Prisoner: {rejectTarget.prisonerName}
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmReject}>
              <div className="e-field" style={{ marginBottom: "12px" }}>
                <label htmlFor="rejection-reason-input">
                  Rejection Reason <span className="e-req">*</span>
                </label>
                <textarea
                  id="rejection-reason-input"
                  rows={3}
                  className={`e-textarea ${formError ? "has-err" : ""}`}
                  placeholder="Example: Morning/evening slot cap reached or visitor ID verification incomplete."
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (formError) setFormError("");
                  }}
                />
                {formError && <span className="e-field-err">{formError}</span>}
              </div>

              <div className="e-head-actions">
                <button
                  type="submit"
                  className="e-btn e-btn-danger"
                  disabled={busyId === rejectTarget.id}
                >
                  Confirm Rejection
                </button>
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  onClick={() => setRejectTarget(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}