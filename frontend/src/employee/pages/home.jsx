import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Wrench, X } from "lucide-react";
import { usePrisoners } from "../data/PrisonerContext";
import { useVisitations } from "../data/VisitationContext";
import { SkeletonBlock, StatCardsSkeleton } from "../components/Skeleton";

// First 3 are always shown. The rest appear after "Show all quick options".
const QUICK_OPTIONS = [
  { title: "Add new prisoner", text: "Register an admission and set the security classification.", to: "/employee/prisoners/new" },
  { title: "Assign prisoner to cell", text: "Find an eligible cell and check separation conflicts.", to: "/employee/assignments" },
  { title: "Log separation restriction", text: "Record who must be kept apart, and why.", to: "/employee/restrictions" },
  { title: "Manage cells & blocks", text: "Create buildings, blocks, and inspect cell capacity.", to: "/employee/cells" },
  { title: "Review visitation requests", text: "Approve or reject pending appointment requests.", to: "/employee/visitation" },
  { title: "Check cell occupancy", text: "View occupancy breakdown across buildings and blocks.", to: "/employee/cells/occupancy" },
];
const QUICK_VISIBLE_COUNT = 3;

const TYPE_TONE = {
  Prisoner: "neutral",
  Cell: "success",
  Building: "success",
  Block: "success",
  Restriction: "danger",
  "Cell Assignment": "accent",
  Maintenance: "warn",
  System: "neutral",
};

const MAINTENANCE_WARN_DAYS = 3;

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function AnimatedNumber({ target }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (typeof target !== "number") return;
    let frame;
    const duration = 450;
    const startTime = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      setDisplay(Math.round(progress * target));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  if (typeof target !== "number") return target;
  return display;
}

export function DeltaBadge({ value, suffix = "" }) {
  if (!value || value === 0) return null;
  const isNeg = value < 0;
  const signed = isNeg ? `${value}` : `+${value}`;
  return (
    <span
      className={`e-delta-pill ${isNeg ? "is-neg" : ""}`}
      title="Change since midnight today. Resets every day."
    >
      {signed}
      {suffix ? ` ${suffix}` : ""} today
    </span>
  );
}

function formatDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

function ActivityItem({ item }) {
  const tone = TYPE_TONE[item.type] || "neutral";
  return (
    <li className="e-activity-item">
      <div className="e-activity-main">
        <span className={`e-badge e-badge-${tone}`}>{item.type}</span>
        <span>{item.message}</span>
      </div>
      <div className="e-activity-meta">
        <span>Recorded by: {item.officer}</span>
        <span>{item.timestamp}</span>
      </div>
    </li>
  );
}

export default function Home() {
  const {
    prisoners,
    cells,
    restrictions,
    activityLog,
    pendingApprovals = 0,
    loading: prisonersLoading,
    error: prisonersError,
  } = usePrisoners();
  const {
    pendingAppointments = [],
    upcomingAppointments = [],
    loading: visitationsLoading,
  } = useVisitations();
  const isPrisonersInitialLoading = Boolean(
    prisonersLoading && prisoners.length === 0 && cells.length === 0
  );
  const isVisitationsInitialLoading = Boolean(
    visitationsLoading &&
      pendingAppointments.length === 0 &&
      upcomingAppointments.length === 0
  );

  const [activeModal, setActiveModal] = useState(null); // "unassigned" | "available" | "activity" | "attention" | "pending-visits"
  const [showAllQuick, setShowAllQuick] = useState(false);

  const inCustody = prisoners.filter((p) => p.status !== "Released" && p.status !== "Inactive");
  const awaitingCell = inCustody.filter((p) => !p.currentCell);
  const activeRestrictions = restrictions.filter((r) => r.status === "Active");
  const maintenanceCells = cells.filter((c) => c.status === "Maintenance");

  const regularCells = cells.filter((c) => !c.isTempHolding);
  const activeCells = regularCells.filter((c) => c.status !== "Maintenance");
  const totalSpaces = activeCells.reduce((sum, c) => sum + c.capacity, 0);
  const occupiedSpaces = activeCells.reduce((sum, c) => sum + c.occupants.length, 0);
  const availableSpaces = Math.max(0, totalSpaces - occupiedSpaces);
  const occupancyPct = totalSpaces > 0 ? Math.round((occupiedSpaces / totalSpaces) * 100) : 0;

  const cellsWithAvailableSpace = activeCells.filter(
    (c) => c.occupants.length < c.capacity
  );

  const recent = [...prisoners]
    .sort((a, b) => String(b.admissionDate || "").localeCompare(String(a.admissionDate || "")))
    .slice(0, 4);

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  const mandatoryConflicts = activeRestrictions.filter(
    (r) =>
      r.level === "Mandatory" &&
      cells.some(
        (c) => c.occupants.includes(r.prisonerA) && c.occupants.includes(r.prisonerB)
      )
  );

  const advisoryConflicts = activeRestrictions.filter(
    (r) =>
      r.level === "Advisory" &&
      cells.some(
        (c) => c.occupants.includes(r.prisonerA) && c.occupants.includes(r.prisonerB)
      )
  );

  const tempEvacuatedAwaitingReturn = inCustody.filter((p) => {
    if (!p.tempMaintenanceFrom) return false;
    const orig = cells.find((c) => c.id === p.tempMaintenanceFrom);
    return orig && orig.status !== "Maintenance";
  });

  const warnUntil = addDaysIso(MAINTENANCE_WARN_DAYS);
  const endingMaintenance = maintenanceCells.filter(
    (c) => c.maintenanceEnd && c.maintenanceEnd <= warnUntil
  );

  const attention = [
    mandatoryConflicts.length > 0 && {
      id: "conflict",
      tone: "danger",
      count: mandatoryConflicts.length,
      shortLabel: "Mandatory conflict",
      label:
        mandatoryConflicts.length === 1
          ? "Mandatory separation pair is sharing a cell"
          : "Mandatory separation pairs are sharing a cell",
      description: "Restricted inmates with a Mandatory rule are currently housed in the same cell and must be separated.",
      cta: "Resolve",
      to: "/employee/restrictions",
    },
    awaitingCell.length > 0 && availableSpaces === 0 && {
      id: "no-space",
      tone: "danger",
      count: awaitingCell.length,
      shortLabel: "No free cell spaces",
      label:
        awaitingCell.length === 1
          ? "Prisoner awaiting a cell with 0 available spaces"
          : "Prisoners awaiting a cell with 0 available spaces",
      description: "All active cells are at full capacity. Add a new cell or adjust housing to accommodate waiting inmates.",
      cta: "Add new cell",
      to: "/employee/cells/new",
    },
    pendingApprovals > 0 && {
      id: "approvals",
      tone: "warn",
      count: pendingApprovals,
      shortLabel: "Pending approval",
      label:
        pendingApprovals === 1
          ? "Assignment waiting for approval"
          : "Assignments waiting for approval",
      description: "Cell assignment requests require supervisor review and approval before placement is finalized.",
      cta: "Review",
      to: "/employee/assignments",
    },
    pendingAppointments.length > 0 && {
      id: "pending-visits",
      tone: "warn",
      count: pendingAppointments.length,
      shortLabel: "Pending visit requests",
      label:
        pendingAppointments.length === 1
          ? "Visitor appointment request awaiting review"
          : "Visitor appointment requests awaiting review",
      description: "Pending visitation requests are waiting for approval or rejection.",
      cta: "Review visits",
      to: "/employee/visitation",
    },
    awaitingCell.length > 0 && {
      id: "awaiting",
      tone: "warn",
      count: awaitingCell.length,
      shortLabel: "Unassigned prisoners",
      label:
        awaitingCell.length === 1
          ? "Prisoner awaiting a cell"
          : "Prisoners awaiting a cell",
      description: "Inmates in custody do not have an assigned cell yet and need placement.",
      cta: "Assign cells",
      to: "/employee/assignments",
    },
    tempEvacuatedAwaitingReturn.length > 0 && {
      id: "temp-return",
      tone: "warn",
      count: tempEvacuatedAwaitingReturn.length,
      shortLabel: "Temp-evacuated return",
      label:
        tempEvacuatedAwaitingReturn.length === 1
          ? "Temporarily moved prisoner ready to return to original cell"
          : "Temporarily moved prisoners ready to return to original cells",
      description: "Maintenance has ended on their original cell. Bring displaced prisoners back to their assigned housing.",
      cta: tempEvacuatedAwaitingReturn.length === 1 ? "Bring back" : "Open cells",
      to:
        tempEvacuatedAwaitingReturn.length === 1
          ? `/employee/cells/${tempEvacuatedAwaitingReturn[0].tempMaintenanceFrom}`
          : "/employee/cells",
    },
    advisoryConflicts.length > 0 && {
      id: "advisory-conflict",
      tone: "warn",
      count: advisoryConflicts.length,
      shortLabel: "Advisory pair sharing cell",
      label:
        advisoryConflicts.length === 1
          ? "Advisory separation pair is sharing a cell"
          : "Advisory separation pairs are sharing a cell",
      description: "Inmates flagged with an Advisory separation rule are housed together; review housing compatibility.",
      cta: "Review",
      to: "/employee/restrictions",
    },
    endingMaintenance.length > 0 && {
      id: "maintenance",
      tone: "warn",
      count: endingMaintenance.length,
      shortLabel: "Maintenance ending",
      label:
        endingMaintenance.length === 1
          ? `Cell under maintenance ending within ${MAINTENANCE_WARN_DAYS} days or overdue`
          : `Cells under maintenance ending within ${MAINTENANCE_WARN_DAYS} days or overdue`,
      description: "Scheduled maintenance window is ending soon or past due. Inspect and restore cell status.",
      cta: endingMaintenance.length === 1 ? "Open cell" : "Open cells",
      to:
        endingMaintenance.length === 1
          ? `/employee/cells/${endingMaintenance[0].id}`
          : "/employee/cells",
    },
    occupancyPct >= 90 && totalSpaces > 0 && {
      id: "high-occupancy",
      tone: "warn",
      count: `${occupancyPct}%`,
      shortLabel: "High occupancy",
      label: `Facility occupancy reached ${occupancyPct}% (${occupiedSpaces}/${totalSpaces} spaces)`,
      description: "Available bed capacity is running low across active cells. Review occupancy by building and block.",
      cta: "View occupancy",
      to: "/employee/cells/occupancy",
    },
  ].filter(Boolean);

  const hasDangerAttention = attention.some((a) => a.tone === "danger");
  const attentionSummaryText = attention
    .map((a) => `${a.count} ${a.shortLabel}`)
    .join(" • ");

  // Card shows only pending visit request count; clicking opens full details modal
  const summary = [
    {
      id: "custody",
      label: "Prisoners in custody",
      value: inCustody.length,
      note: `${awaitingCell.length} awaiting a cell`,
      onClick: () => setActiveModal("unassigned"),
    },
    {
      id: "spaces",
      label: "Available cell spaces",
      value: availableSpaces,
      note: `Across ${cellsWithAvailableSpace.length} open cell(s)`,
      onClick: () => setActiveModal("available"),
    },
    {
      id: "restrictions",
      label: "Active separation restrictions",
      value: activeRestrictions.length,
      note: `${regularCells.length} total cells in directory`,
      to: "/employee/restrictions",
    },
    {
      id: "visit-requests",
      label: "Pending visit requests",
      value: pendingAppointments.length,
      note: `${pendingAppointments.length} pending request(s)`,
      onClick: () => setActiveModal("pending-visits"),
    },
  ];

  const visibleQuick = showAllQuick
    ? QUICK_OPTIONS
    : QUICK_OPTIONS.slice(0, QUICK_VISIBLE_COUNT);

  return (
    <div className="e-page">
      <header className="e-page-head">
        <h1>Home</h1>
        <p>{today}</p>
      </header>

      {prisonersError && (
        <div className="e-alert-box is-danger" role="alert">
          {prisonersError}
        </div>
      )}

      {/* Needs attention */}
      <section className="e-attention" aria-labelledby="attention-title">
        <h2 id="attention-title">Needs attention</h2>
        {isPrisonersInitialLoading ? (
          <div className="e-attention-list">
            <div className="e-card" style={{ padding: "12px" }}>
              <SkeletonBlock width="70%" height="14px" />
            </div>
          </div>
        ) : attention.length === 0 ? (
          <p className="e-empty">Nothing needs attention right now.</p>
        ) : attention.length === 1 ? (
          <ul className="e-attention-list">
            <li className={`e-attention-item is-${attention[0].tone}`}>
              <span className="e-attention-count">{attention[0].count}</span>
              <span className="e-attention-text">{attention[0].label}</span>
              <Link className="e-btn e-btn-primary" to={attention[0].to}>
                {attention[0].cta} <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </li>
          </ul>
        ) : (
          <ul className="e-attention-list">
            <li className={`e-attention-item is-${hasDangerAttention ? "danger" : "warn"}`}>
              <span className="e-attention-count">{attention.length}</span>
              <span className="e-attention-text">
                {attention.length} items need attention: {attentionSummaryText}
              </span>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setActiveModal("attention")}
              >
                View <ArrowUpRight size={16} aria-hidden="true" />
              </button>
            </li>
          </ul>
        )}
      </section>

      {/* Summary cards */}
      <section className="e-summary" aria-label="Facility summary">
        {isPrisonersInitialLoading ? (
          <StatCardsSkeleton count={4} />
        ) : (
          summary.map((s) => {
          const isCardLoading = s.id === "visit-requests" && isVisitationsInitialLoading;
          const inner = isCardLoading ? (
            <>
              <div className="e-stat-top">
                <SkeletonBlock width="56px" height="28px" radius="8px" />
              </div>
              <SkeletonBlock width="70%" height="13px" style={{ marginTop: "8px" }} />
              <SkeletonBlock width="50%" height="11px" style={{ marginTop: "6px" }} />
            </>
          ) : (
            <>
              <div className="e-stat-top">
                <div className="e-stat-value">
                  <AnimatedNumber target={s.value} />
                </div>
                <ArrowUpRight className="e-stat-arrow" size={18} aria-hidden="true" />
              </div>
              <div className="e-stat-label">{s.label}</div>
              <div className="e-stat-note">{s.note}</div>
            </>
          );

          return s.to ? (
            <Link className="e-stat e-stat-btn" to={s.to} key={s.id}>
              {inner}
            </Link>
          ) : (
            <button
              type="button"
              className="e-stat e-stat-btn"
              key={s.id}
              onClick={s.onClick}
            >
              {inner}
            </button>
          );
        })
        )}
      </section>

      <div className="e-home-grid">
        <section aria-labelledby="quick-title">
          <h2 id="quick-title">Quick options</h2>
          <div className="e-actions">
            {visibleQuick.map((a) => (
              <Link className="e-action" to={a.to} key={a.title}>
                <span className="e-action-title">
                  {a.title}
                  <ArrowUpRight size={18} aria-hidden="true" />
                </span>
                <span className="e-action-text">{a.text}</span>
              </Link>
            ))}
          </div>
          <button
            type="button"
            className="e-btn e-btn-outline e-quick-toggle"
            aria-expanded={showAllQuick}
            onClick={() => setShowAllQuick((v) => !v)}
          >
            {showAllQuick
              ? "Show fewer quick options"
              : `Show all quick options (${QUICK_OPTIONS.length})`}
          </button>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "24px",
              marginBottom: "8px",
            }}
          >
            <h3 style={{ margin: 0 }}>Recent activity log</h3>
            {activityLog.length > 5 && (
              <button
                type="button"
                className="e-btn e-btn-outline"
                style={{ padding: "5px 12px" }}
                onClick={() => setActiveModal("activity")}
              >
                See All ({activityLog.length})
              </button>
            )}
          </div>

          <ul className="e-activity-feed">
            {activityLog.slice(0, 5).map((item) => (
              <ActivityItem item={item} key={item.id} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="today-title">
          <h2 id="today-title">Today's snapshot</h2>

          <h3>Cells under maintenance</h3>
          {maintenanceCells.length === 0 ? (
            <p className="e-empty">No cells are currently under maintenance.</p>
          ) : (
            <ul className="e-list">
              {maintenanceCells.map((c) => (
                <li key={c.id}>
                  <Link className="e-row" to={`/employee/cells/${c.id}`}>
                    <span>
                      <Wrench size={14} style={{ marginRight: 6, verticalAlign: "middle" }} />
                      <strong>{c.id}</strong> — {c.name}
                    </span>
                    <span className="e-badge-warn">
                      {c.maintenanceStart
                        ? `${c.maintenanceStart}${c.maintenanceEnd ? ` → ${c.maintenanceEnd}` : ""}`
                        : "Maintenance active"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <h3>Recently admitted</h3>
          <ul className="e-list">
            {recent.map((p) => (
              <li key={p.id}>
                <Link className="e-row" to={`/employee/prisoners/${p.id}`}>
                  <span>{p.firstName} {p.lastName}</span>
                  <span className="e-soft">{formatDate(p.admissionDate)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <h3>Upcoming appointments</h3>
          {isVisitationsInitialLoading ? (
            <ul className="e-list" aria-hidden="true">
              {[1, 2].map((n) => (
                <li key={n} className="e-row">
                  <SkeletonBlock width="58%" height="14px" />
                  <SkeletonBlock width="24%" height="12px" />
                </li>
              ))}
            </ul>
          ) : upcomingAppointments.length === 0 ? (
            <p className="e-empty">No upcoming approved or checked-in appointments scheduled.</p>
          ) : (
            <ul className="e-list">
              {upcomingAppointments.slice(0, 5).map((appt) => (
                <li key={appt.id}>
                  <Link className="e-row" to="/employee/visitation">
                    <span>
                      <strong>#{appt.appointmentID}</strong> {appt.visitorName} →{" "}
                      {appt.prisonerName}
                    </span>
                    <span className="e-soft">
                      {String(appt.appointmentDate).slice(0, 10)} • {appt.startTime}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Modal: Pending Visit Requests Details */}
      {activeModal === "pending-visits" && (
        <div className="e-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Pending Visit Requests Details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Pending Visit Requests ({pendingAppointments.length})</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Full details for appointments awaiting approval or rejection
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <X size={18} />
              </button>
            </div>

            {pendingAppointments.length === 0 ? (
              <p className="e-empty" style={{ marginBottom: "16px" }}>
                There are no pending visit requests right now.
              </p>
            ) : (
              <div className="e-table-wrap" style={{ marginBottom: "16px" }}>
                <table className="e-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Visitor</th>
                      <th>Prisoner</th>
                      <th>Date & Time</th>
                      <th>Purpose</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingAppointments.map((appt) => (
                      <tr key={appt.id}>
                        <td>#{appt.appointmentID}</td>
                        <td>
                          <strong>{appt.visitorName}</strong>
                          <div className="e-soft">{appt.visitorStatus}</div>
                        </td>
                        <td>
                          <strong>{appt.prisonerName}</strong>
                          <div className="e-soft">{appt.prisonerStatus}</div>
                        </td>
                        <td>
                          <div>{String(appt.appointmentDate).slice(0, 10)}</div>
                          <div className="e-soft">
                            {appt.startTime} - {appt.endTime}
                          </div>
                        </td>
                        <td>{appt.purpose || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="e-head-actions">
              <Link
                to="/employee/visitation"
                className="e-btn e-btn-primary"
                onClick={() => setActiveModal(null)}
              >
                Open Visitation Management <ArrowUpRight size={16} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-outline"
                onClick={() => setActiveModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 0: All Needs Attention Items */}
      {activeModal === "attention" && (
        <div className="e-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Items Needing Attention"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Needs Attention ({attention.length})</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Active alerts requiring officer action across modules
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <X size={18} />
              </button>
            </div>

            <ul className="e-attention-modal-list">
              {attention.map((a) => (
                <li
                  key={a.id}
                  className={`e-attention-modal-row is-${a.tone}`}
                >
                  <span
                    className="e-attention-count"
                    style={
                      a.tone === "danger"
                        ? { background: "#C62828", color: "#fff" }
                        : undefined
                    }
                  >
                    {a.count}
                  </span>
                  <div>
                    <div className="e-attention-modal-title">{a.label}</div>
                    <div className="e-attention-modal-desc">{a.description}</div>
                  </div>
                  <Link
                    to={a.to}
                    className="e-btn e-btn-primary"
                    onClick={() => setActiveModal(null)}
                  >
                    {a.cta} <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="e-btn e-btn-outline"
              onClick={() => setActiveModal(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Modal 1: Unassigned Prisoners Preview */}
      {activeModal === "unassigned" && (
        <div className="e-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Prisoners Awaiting Cell Assignment"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Unassigned Prisoners ({awaitingCell.length})</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Latest inmates in custody still awaiting cell assignment
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <X size={18} />
              </button>
            </div>

            {awaitingCell.length === 0 ? (
              <p className="e-empty" style={{ marginBottom: "16px" }}>
                All active prisoners are currently assigned to a cell.
              </p>
            ) : (
              <ul className="e-list" style={{ marginBottom: "16px" }}>
                {awaitingCell.slice(0, 4).map((p) => (
                  <li key={p.id}>
                    <Link
                      className="e-row"
                      to={`/employee/prisoners/${p.id}`}
                      onClick={() => setActiveModal(null)}
                    >
                      <span>
                        <strong>{p.id}</strong> — {p.firstName} {p.lastName}
                      </span>
                      <span className="e-soft">{p.classification}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <div className="e-head-actions">
              <Link
                to="/employee/assignments"
                className="e-btn e-btn-primary"
                onClick={() => setActiveModal(null)}
              >
                View All Prisoners & Assign Cells <ArrowUpRight size={16} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-outline"
                onClick={() => setActiveModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Available Cell Spaces & Buildings */}
      {activeModal === "available" && (
        <div className="e-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Available Cell Spaces"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Available Cell Spaces ({availableSpaces})</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Open bed spaces currently ready across buildings and blocks
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <X size={18} />
              </button>
            </div>

            {cellsWithAvailableSpace.length === 0 ? (
              <p className="e-empty" style={{ marginBottom: "16px" }}>
                No available cell spaces right now. All cells are either full or under maintenance.
              </p>
            ) : (
              <div className="e-table-wrap" style={{ marginBottom: "16px" }}>
                <table className="e-table">
                  <thead>
                    <tr>
                      <th>Cell</th>
                      <th>Building / Block</th>
                      <th>Classification</th>
                      <th>Available Spaces</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cellsWithAvailableSpace.map((c) => {
                      const freeBeds = Math.max(0, c.capacity - c.occupants.length);
                      return (
                        <tr key={c.id}>
                          <td>
                            <Link
                              to={`/employee/cells/${c.id}`}
                              onClick={() => setActiveModal(null)}
                              style={{ fontWeight: 600, color: "var(--e-indigo)" }}
                            >
                              {c.id}
                            </Link>{" "}
                            ({c.name})
                          </td>
                          <td>
                            {c.building || "No Building"} /{" "}
                            {c.block || "No Block"}
                          </td>
                          <td>{c.classification}</td>
                          <td>
                            <strong>{freeBeds}</strong> of {c.capacity} free
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="e-head-actions">
              <Link
                to="/employee/cells/occupancy"
                className="e-btn e-btn-primary"
                onClick={() => setActiveModal(null)}
              >
                Open Cell Occupancy Overview <ArrowUpRight size={16} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-outline"
                onClick={() => setActiveModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Full Recent Activity Log */}
      {activeModal === "activity" && (
        <div className="e-modal-backdrop" onClick={() => setActiveModal(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Full Activity Log"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>All Shift Activity Logs ({activityLog.length})</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Complete audit trail recorded during this session
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setActiveModal(null)}
              >
                <X size={18} />
              </button>
            </div>

            <ul className="e-activity-feed" style={{ marginBottom: "16px" }}>
              {activityLog.map((item) => (
                <ActivityItem item={item} key={item.id} />
              ))}
            </ul>

            <button
              type="button"
              className="e-btn e-btn-outline"
              onClick={() => setActiveModal(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}