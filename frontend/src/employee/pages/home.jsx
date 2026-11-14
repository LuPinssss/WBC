import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Wrench, X } from "lucide-react";
import { usePrisoners } from "../data/PrisonerContext";

const QUICK_OPTIONS = [
  { title: "Add new prisoner",           text: "Register an admission and set the security classification.", to: "/employee/prisoners/new" },
  { title: "Manage cells & blocks",      text: "Create buildings, blocks, and inspect cell capacity.",       to: "/employee/cells" },
  { title: "Log separation restriction", text: "Record who must be kept apart, and why.",                    to: "/employee/restrictions" },
  { title: "Assign prisoner to cell",    text: "Find an eligible cell and check separation conflicts.",      to: "/employee/assignments" },
  { title: "Review visitation requests", text: "Approve or reject pending appointment requests.",            to: "/employee/visitation" },
  { title: "Check cell occupancy",       text: "View occupancy breakdown across buildings and blocks.",      to: "/employee/cells/occupancy" },
];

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
  return (
    <span className={`e-delta-pill ${isNeg ? "is-neg" : ""}`}>
      {isNeg ? value : `+${value}`}
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}

function formatDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function Home() {
  const { prisoners, cells, restrictions, activityLog, dailyStats } = usePrisoners();

  const [activeModal, setActiveModal] = useState(null); // "unassigned" | "available" | "activity"

  const inCustody = prisoners.filter((p) => p.status !== "Released");
  const awaitingCell = inCustody.filter((p) => !p.currentCell);
  const activeRestrictions = restrictions.filter((r) => r.status === "Active");
  const maintenanceCells = cells.filter((c) => c.status === "Maintenance");

  const regularCells = cells.filter((c) => !c.isTempHolding);
  const activeCells = regularCells.filter((c) => c.status !== "Maintenance");
  const totalSpaces = activeCells.reduce((sum, c) => sum + c.capacity, 0);
  const occupiedSpaces = activeCells.reduce((sum, c) => sum + c.occupants.length, 0);
  const availableSpaces = Math.max(0, totalSpaces - occupiedSpaces);

  const cellsWithAvailableSpace = activeCells.filter(
    (c) => c.occupants.length < c.capacity
  );

  const recent = [...prisoners]
    .sort((a, b) => b.admissionDate.localeCompare(a.admissionDate))
    .slice(0, 4);

  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  });

  const summary = [
    {
      id: "custody",
      label: "Prisoners in custody",
      value: inCustody.length,
      delta: dailyStats.prisonersDelta,
      note: `${awaitingCell.length} awaiting a cell (Click to preview)`,
      onClick: () => setActiveModal("unassigned"),
    },
    {
      id: "spaces",
      label: "Available cell spaces",
      value: availableSpaces,
      delta: dailyStats.availableSpacesDelta,
      note: `Across ${cellsWithAvailableSpace.length} open cell(s) (Click to view)`,
      onClick: () => setActiveModal("available"),
    },
    {
      id: "restrictions",
      label: "Active separation restrictions",
      value: activeRestrictions.length,
      delta: dailyStats.restrictionsDelta,
      note: `${regularCells.length} total cells in directory`,
      onClick: null,
    },
    {
      id: "appointments",
      label: "Upcoming appointments",
      value: "—",
      delta: 0,
      note: "Visitation module pending",
      onClick: null,
    },
  ];

  return (
    <div className="e-page">
      <header className="e-page-head">
        <h1>Home</h1>
        <p>{today}</p>
      </header>

      <section className="e-summary" aria-label="Facility summary">
        {summary.map((s) => {
          const inner = (
            <>
              <div className="e-stat-top">
                <div className="e-stat-value">
                  <AnimatedNumber target={s.value} />
                </div>
                <DeltaBadge value={s.delta} />
              </div>
              <div className="e-stat-label">{s.label}</div>
              <div className="e-stat-note">{s.note}</div>
            </>
          );

          return s.onClick ? (
            <button
              type="button"
              className="e-stat e-stat-btn"
              key={s.label}
              onClick={s.onClick}
            >
              {inner}
            </button>
          ) : (
            <div className="e-stat" key={s.label}>
              {inner}
            </div>
          );
        })}
      </section>

      <div className="e-home-grid">
        <section aria-labelledby="quick-title">
          <h2 id="quick-title">Quick options</h2>
          <div className="e-actions">
            {QUICK_OPTIONS.map((a) => (
              <Link className="e-action" to={a.to} key={a.title}>
                <span className="e-action-title">
                  {a.title}
                  <ArrowUpRight size={18} aria-hidden="true" />
                </span>
                <span className="e-action-text">{a.text}</span>
              </Link>
            ))}
          </div>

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
                style={{ padding: "5px 12px", fontSize: "12px" }}
                onClick={() => setActiveModal("activity")}
              >
                See All ({activityLog.length})
              </button>
            )}
          </div>

          <ul className="e-activity-feed">
            {activityLog.slice(0, 5).map((item) => (
              <li className="e-activity-item" key={item.id}>
                <div>{item.message}</div>
                <div className="e-activity-meta">
                  <span>Recorded by: {item.officer}</span>
                  <span>{item.timestamp}</span>
                </div>
              </li>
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
          <p className="e-empty">
            No upcoming appointments scheduled yet. This panel will populate once Visitation Management is built.
          </p>
        </section>
      </div>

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
                <li className="e-activity-item" key={item.id}>
                  <div>{item.message}</div>
                  <div className="e-activity-meta">
                    <span>Recorded by: {item.officer}</span>
                    <span>{item.timestamp}</span>
                  </div>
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
    </div>
  );
}