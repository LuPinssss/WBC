import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
  ArrowUpRight,
  ArrowUpDown,
  Camera,
  Building2,
  History,
  X,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { getTankClass } from "../cells/CellList";

export default function AssignmentList() {
  const {
    assignments,
    prisoners,
    cells,
    cellHistory,
    pendingApprovals,
    approveAssignment,
    rejectAssignment,
  } = usePrisoners();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [sortOrder, setSortOrder] = useState("newest");
  const [canApprove, setCanApprove] = useState(true);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState("");

  // Popups inside Assignment module
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);
  const [previewCellId, setPreviewCellId] = useState(null);
  const [historyPrisonerId, setHistoryPrisonerId] = useState(null);

  const previewPrisoner = useMemo(
    () => prisoners.find((p) => p.id === previewPrisonerId) || null,
    [prisoners, previewPrisonerId]
  );

  const previewCell = useMemo(
    () => cells.find((c) => c.id === previewCellId) || null,
    [cells, previewCellId]
  );

  const historyPrisoner = useMemo(
    () => prisoners.find((p) => p.id === historyPrisonerId) || null,
    [prisoners, historyPrisonerId]
  );

  const historyRows = historyPrisonerId
    ? cellHistory[historyPrisonerId] || []
    : [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = assignments.filter((a) => {
      const p = prisoners.find((item) => item.id === a.prisonerId);
      const cell = cells.find((item) => item.id === a.toCellId);
      const hay = `${a.id} ${a.prisonerId} ${p?.firstName || ""} ${
        p?.lastName || ""
      } ${a.fromCellId || ""} ${a.toCellId} ${cell?.name || ""} ${
        a.reason
      }`.toLowerCase();

      const matchesQ = !q || hay.includes(q);
      const matchesStatus = statusFilter === "All" || a.status === statusFilter;
      const matchesType = typeFilter === "All" || a.type === typeFilter;
      return matchesQ && matchesStatus && matchesType;
    });

    return sortOrder === "oldest" ? [...list].reverse() : list;
  }, [assignments, prisoners, cells, query, statusFilter, typeFilter, sortOrder]);

  function handleApprove(item) {
    setActionError("");
    const res = approveAssignment(item.id);
    if (!res.ok) setActionError(res.error);
  }

  function handleConfirmReject(e) {
    e.preventDefault();
    if (!rejectModal) return;
    const res = rejectAssignment(rejectModal.id, rejectReason);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setRejectModal(null);
    setRejectReason("");
    setActionError("");
  }

  const previewCellPct =
    previewCell && previewCell.capacity > 0
      ? Math.min(
          100,
          Math.round(
            (previewCell.occupants.length / previewCell.capacity) * 100
          )
        )
      : 0;

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Cell Assignments</h1>
          <p>
            Manage housing placements, cell transfers, and supervisor approvals (
            {assignments.length} records • {pendingApprovals} pending).
          </p>
        </div>

        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() =>
              setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))
            }
            title="Toggle order between Newest and Oldest assignments"
          >
            <ArrowUpDown size={16} />
            {sortOrder === "newest"
              ? "Order: Newest First"
              : "Order: Oldest First"}
          </button>

          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() => setCanApprove((v) => !v)}
            title="Simulation toggle: switch between Supervisor (can approve) and Standard Officer view"
          >
            <ShieldCheck size={16} />
            Sim Role: {canApprove ? "Supervisor (Can Approve)" : "Standard Officer"}
          </button>

          <Link to="/employee/assignments/new" className="e-btn e-btn-primary">
            <Plus size={18} />
            New Assignment
          </Link>
        </div>
      </div>

      {actionError && (
        <div className="e-alert-box is-danger" role="alert">
          {actionError}
        </div>
      )}

      {pendingApprovals > 0 && (
        <div className="e-alert-box" role="status">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <span>
              <Clock
                size={15}
                style={{ verticalAlign: "text-bottom", marginRight: 6 }}
              />
              <strong>{pendingApprovals} assignment(s)</strong> awaiting supervisor
              approval before inmate relocation takes effect.
            </span>
            {statusFilter !== "Pending" && (
              <button
                type="button"
                className="e-btn e-btn-outline"
                style={{ padding: "6px 12px", fontSize: "13px" }}
                onClick={() => setStatusFilter("Pending")}
              >
                Filter Pending Only
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search assignment ID, prisoner name/ID, cell, or reason..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter by assignment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All Statuses</option>
          <option value="Pending">Pending Approval</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by assignment type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="All">All Types</option>
          <option value="New">New Placement</option>
          <option value="Transfer">Cell Transfer</option>
        </select>
      </div>

      {/* Assignment Table */}
      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Assignment ID</th>
              <th>Prisoner</th>
              <th>Cell Assignment</th>
              <th>Type & Reason</th>
              <th>Status</th>
              <th>Requested / Decided</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "32px" }}>
                  No cell assignments match your current filters.
                </td>
              </tr>
            ) : (
              filtered.map((a) => {
                const p = prisoners.find((item) => item.id === a.prisonerId);
                const destCell = cells.find((item) => item.id === a.toCellId);

                return (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 600 }}>{a.id}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setPreviewPrisonerId(a.prisonerId)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: "var(--e-indigo)",
                          fontWeight: 600,
                          fontFamily: "inherit",
                          fontSize: "14px",
                          textDecoration: "underline",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        {a.prisonerId} —{" "}
                        {p ? `${p.firstName} ${p.lastName}` : "Unknown"}
                      </button>
                      {p && (
                        <div className="e-soft" style={{ fontSize: "12px" }}>
                          {p.classification} Security • {p.status}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {a.fromCellId ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewCellId(a.fromCellId)}
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                color: "var(--e-ink-soft)",
                                fontWeight: 600,
                                fontFamily: "inherit",
                                fontSize: "13px",
                                textDecoration: "underline",
                                cursor: "pointer",
                              }}
                            >
                              {a.fromCellId}
                            </button>{" "}
                            →{" "}
                          </>
                        ) : (
                          ""
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewCellId(a.toCellId)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            color: "var(--e-indigo)",
                            fontWeight: 600,
                            fontFamily: "inherit",
                            fontSize: "14px",
                            textDecoration: "underline",
                            cursor: "pointer",
                          }}
                        >
                          {a.toCellId}
                        </button>
                      </div>
                      {destCell && (
                        <div className="e-soft" style={{ fontSize: "12px" }}>
                          {destCell.name} ({destCell.classification})
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className="e-badge e-badge-neutral"
                        style={{ marginBottom: "4px" }}
                      >
                        {a.type}
                      </span>
                      <div style={{ fontSize: "13px" }}>{a.reason}</div>
                      {a.warnings && a.warnings.length > 0 && (
                        <div
                          style={{
                            fontSize: "12px",
                            color: "#9A3412",
                            marginTop: "4px",
                          }}
                        >
                          <AlertTriangle
                            size={12}
                            style={{ verticalAlign: "text-bottom", marginRight: 4 }}
                          />
                          {a.warnings[0]}
                        </div>
                      )}
                      {a.status === "Rejected" && a.rejectionReason && (
                        <div
                          style={{
                            fontSize: "12px",
                            color: "#C62828",
                            marginTop: "4px",
                          }}
                        >
                          Rejected: {a.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td>
                      {a.status === "Pending" && (
                        <span className="e-badge-warn">
                          <Clock size={12} style={{ marginRight: 4 }} />
                          Pending Approval
                        </span>
                      )}
                      {a.status === "Approved" && (
                        <span className="e-badge e-badge-success">
                          <CheckCircle2 size={12} /> Approved
                        </span>
                      )}
                      {a.status === "Rejected" && (
                        <span className="e-badge e-badge-danger">
                          <XCircle size={12} /> Rejected
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: "13px", fontWeight: 500 }}>
                        {a.requestedBy}
                      </div>
                      <div className="e-soft" style={{ fontSize: "12px" }}>
                        {a.requestedAt}
                        {a.decidedAt && a.status !== "Pending"
                          ? ` • ${a.status} ${a.decidedAt}`
                          : ""}
                      </div>
                    </td>
                    <td>
                      {a.status === "Pending" ? (
                        canApprove ? (
                          <div className="e-row-actions">
                            <button
                              type="button"
                              className="e-action-icon e-action-btn"
                              onClick={() => handleApprove(a)}
                            >
                              <CheckCircle2 size={15} /> Approve
                            </button>
                            <button
                              type="button"
                              className="e-action-icon e-action-btn is-delete"
                              onClick={() => {
                                setRejectModal(a);
                                setRejectReason("");
                                setActionError("");
                              }}
                            >
                              <XCircle size={15} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="e-soft" style={{ fontSize: "12px" }}>
                            Awaiting supervisor
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          className="e-action-icon e-action-btn"
                          onClick={() => setHistoryPrisonerId(a.prisonerId)}
                        >
                          <History size={14} /> History
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Prisoner Quick Profile Popup */}
      {previewPrisoner && (
        <div
          className="e-modal-backdrop"
          onClick={() => setPreviewPrisonerId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Inmate Quick Profile"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>
                  {previewPrisoner.firstName} {previewPrisoner.lastName}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Inmate Quick Profile • {previewPrisoner.id}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setPreviewPrisonerId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                gap: "18px",
                alignItems: "center",
                padding: "16px",
                borderRadius: "12px",
                background: "var(--e-surface)",
                marginBottom: "18px",
              }}
            >
              <div className="e-photo-box">
                <Camera size={24} />
                <span>Inmate Photo</span>
                <span>{previewPrisoner.id}</span>
              </div>

              <dl className="e-dl" style={{ flex: 1 }}>
                <div className="e-dl-row">
                  <dt>Current Cell</dt>
                  <dd>{previewPrisoner.currentCell || "Unassigned"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Primary Offense</dt>
                  <dd>{previewPrisoner.offense}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Classification</dt>
                  <dd>{previewPrisoner.classification} Security</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Custody Status</dt>
                  <dd>{previewPrisoner.status}</dd>
                </div>
              </dl>
            </div>

            <div className="e-head-actions">
              <Link
                to={`/employee/prisoners/${previewPrisoner.id}`}
                className="e-btn e-btn-outline"
                onClick={() => setPreviewPrisonerId(null)}
              >
                Open Full Prisoner Record <ArrowUpRight size={15} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setPreviewPrisonerId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cell Quick Overview Popup with Visual Liquid-Fill Container */}
      {previewCell && (
        <div
          className="e-modal-backdrop"
          onClick={() => setPreviewCellId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cell Quick Details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Building2 size={19} />
                  {previewCell.id} — {previewCell.name}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Cell Location & Capacity Overview
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setPreviewCellId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "18px",
                padding: "16px",
                borderRadius: "12px",
                background: "var(--e-surface)",
                marginBottom: "18px",
              }}
            >
              <div className={`${getTankClass(previewCell)} is-lg`}>
                <div
                  className="e-cell-liquid"
                  style={{
                    height: `${
                      previewCell.status === "Maintenance"
                        ? 100
                        : previewCellPct
                    }%`,
                  }}
                />
                <span className="e-cell-tank-label">
                  {previewCell.status === "Maintenance"
                    ? "MAINT"
                    : `${previewCell.occupants.length}/${previewCell.capacity}`}
                </span>
              </div>

              <dl className="e-dl" style={{ flex: 1 }}>
                <div className="e-dl-row">
                  <dt>Building</dt>
                  <dd>{previewCell.building || "Unassigned Building"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Block</dt>
                  <dd>{previewCell.block || "Unassigned Block"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Cell</dt>
                  <dd>
                    {previewCell.id} ({previewCell.name})
                  </dd>
                </div>
                <div className="e-dl-row">
                  <dt>Current Capacity</dt>
                  <dd>
                    <strong>
                      {previewCell.occupants.length} / {previewCell.capacity}
                    </strong>{" "}
                    beds ({previewCellPct}% • {previewCell.classification}{" "}
                    Security • {previewCell.status})
                  </dd>
                </div>
              </dl>
            </div>

            <div className="e-head-actions">
              <Link
                to={`/employee/cells/${previewCell.id}`}
                className="e-btn e-btn-outline"
                onClick={() => setPreviewCellId(null)}
              >
                Open Full Cell Details <ArrowUpRight size={15} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setPreviewCellId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Prisoner Assignment History Popup (Stays inside Cell Assignments) */}
      {historyPrisoner && (
        <div
          className="e-modal-backdrop"
          onClick={() => setHistoryPrisonerId(null)}
        >
          <div
            className="e-modal"
            style={{ maxWidth: "680px" }}
            role="dialog"
            aria-modal="true"
            aria-label="Prisoner Assignment History"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <History size={19} />
                  Assignment History — {historyPrisoner.firstName}{" "}
                  {historyPrisoner.lastName} ({historyPrisoner.id})
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Current Cell:{" "}
                  <strong>{historyPrisoner.currentCell || "Unassigned"}</strong>{" "}
                  • {historyPrisoner.classification} Security
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close history popup"
                onClick={() => setHistoryPrisonerId(null)}
              >
                <X size={18} />
              </button>
            </div>

            {historyRows.length === 0 ? (
              <p className="e-empty">No assignment history recorded yet.</p>
            ) : (
              <div className="e-table-wrap" style={{ marginBottom: "16px" }}>
                <table className="e-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Cell / Location</th>
                      <th>Action / Reason</th>
                      <th>Recorded By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.map((h) => (
                      <tr key={h.id}>
                        <td>{h.date}</td>
                        <td>
                          <strong>{h.cell}</strong>
                        </td>
                        <td>{h.action}</td>
                        <td>{h.officer}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="e-head-actions">
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setHistoryPrisonerId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div
          className="e-modal-backdrop"
          onClick={() => setRejectModal(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Reject Assignment Request"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Reject Assignment {rejectModal.id}</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Provide a reason for rejecting placement of{" "}
                  <strong>{rejectModal.prisonerId}</strong> into{" "}
                  <strong>{rejectModal.toCellId}</strong>.
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmReject}>
              <div className="e-field" style={{ marginBottom: "16px" }}>
                <label htmlFor="rejectReasonInput">
                  Rejection Reason <span className="e-req">*</span>
                </label>
                <textarea
                  id="rejectReasonInput"
                  rows={3}
                  className="e-textarea"
                  placeholder="Explain why this cell assignment cannot be approved..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>

              <div className="e-head-actions">
                <button type="submit" className="e-btn e-btn-danger">
                  <XCircle size={16} />
                  Confirm Rejection
                </button>
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  onClick={() => setRejectModal(null)}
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