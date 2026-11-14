import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Power,
  AlertTriangle,
  Pencil,
  Camera,
  X,
  ArrowUpRight,
  ArrowUpDown,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";

export default function RestrictionList() {
  const {
    restrictions,
    prisoners,
    cells,
    updateRestriction,
    deleteRestriction,
  } = usePrisoners();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [levelFilter, setLevelFilter] = useState("All");
  const [sortOrder, setSortOrder] = useState("newest"); // "newest" | "oldest"
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);

  const previewPrisoner = useMemo(
    () => prisoners.find((p) => p.id === previewPrisonerId) || null,
    [prisoners, previewPrisonerId]
  );

  const sameCellConflicts = useMemo(() => {
    return restrictions
      .filter((r) => r.status === "Active")
      .flatMap((r) =>
        cells
          .filter(
            (c) =>
              c.occupants.includes(r.prisonerA) &&
              c.occupants.includes(r.prisonerB)
          )
          .map((c) => ({ ...r, cellId: c.id, cellName: c.name }))
      );
  }, [restrictions, cells]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = restrictions.filter((r) => {
      const pA = prisoners.find((p) => p.id === r.prisonerA);
      const pB = prisoners.find((p) => p.id === r.prisonerB);
      const text = `${r.id} ${r.prisonerA} ${r.prisonerB} ${pA?.firstName || ""} ${
        pA?.lastName || ""
      } ${pB?.firstName || ""} ${pB?.lastName || ""} ${r.reason}`.toLowerCase();

      const matchesQuery = !q || text.includes(q);
      const matchesStatus =
        statusFilter === "All" || r.status === statusFilter;
      const matchesLevel = levelFilter === "All" || r.level === levelFilter;
      return matchesQuery && matchesStatus && matchesLevel;
    });

    // restrictions state prepends new records (newest first by default)
    return sortOrder === "oldest" ? [...list].reverse() : list;
  }, [restrictions, prisoners, query, statusFilter, levelFilter, sortOrder]);

  function formatPrisonerLabel(pid) {
    const p = prisoners.find((item) => item.id === pid);
    return p ? `${pid} (${p.firstName} ${p.lastName})` : pid;
  }

  function handleToggleStatus(rule) {
    const nextStatus = rule.status === "Active" ? "Inactive" : "Active";
    updateRestriction(rule.id, { status: nextStatus });
  }

  function handleDelete(rule) {
    const ok = window.confirm(
      `Remove separation restriction ${rule.id} between ${rule.prisonerA} and ${rule.prisonerB}? This will also update their separation flags.`
    );
    if (ok) {
      deleteRestriction(rule.id);
    }
  }

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Separation Restrictions</h1>
          <p>
            Manage two-way inmate separation rules ({restrictions.length} total).
          </p>
        </div>

        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() =>
              setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))
            }
            title="Toggle order between Newest and Oldest restrictions"
          >
            <ArrowUpDown size={16} />
            {sortOrder === "newest" ? "Order: Newest First" : "Order: Oldest First"}
          </button>

          <Link to="/employee/restrictions/new" className="e-btn e-btn-primary">
            <Plus size={18} />
            Log New Restriction
          </Link>
        </div>
      </div>

      {sameCellConflicts.length > 0 && (
        <div className="e-alert-box is-danger" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
            <AlertTriangle size={18} />
            {sameCellConflicts.length} Active Same-Cell Conflict(s) Detected
          </div>
          {sameCellConflicts.map((c) => (
            <div key={c.id} style={{ marginTop: "6px" }}>
              Cell <strong>{c.cellId}</strong> ({c.cellName}) houses restricted pair{" "}
              <strong>{c.prisonerA}</strong> and <strong>{c.prisonerB}</strong> ({c.id}).
            </div>
          ))}
        </div>
      )}

      {/* Search & Filters */}
      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search rule ID, prisoner ID/name, or reason..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter by enforcement level"
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
        >
          <option value="All">All Enforcement Levels</option>
          <option value="Mandatory">Mandatory (Blocks)</option>
          <option value="Advisory">Advisory (Warns)</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Rule ID</th>
              <th>Prisoner A</th>
              <th>Prisoner B</th>
              <th>Enforcement</th>
              <th>Reason</th>
              <th>Status</th>
              <th>Recorded By / Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: "32px" }}>
                  No separation restrictions match your current filters.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600 }}>{r.id}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setPreviewPrisonerId(r.prisonerA)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "var(--e-indigo)",
                        fontWeight: 500,
                        fontFamily: "inherit",
                        fontSize: "14px",
                        textDecoration: "underline",
                        cursor: "pointer",
                      }}
                    >
                      {formatPrisonerLabel(r.prisonerA)}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setPreviewPrisonerId(r.prisonerB)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "var(--e-indigo)",
                        fontWeight: 500,
                        fontFamily: "inherit",
                        fontSize: "14px",
                        textDecoration: "underline",
                        cursor: "pointer",
                      }}
                    >
                      {formatPrisonerLabel(r.prisonerB)}
                    </button>
                  </td>
                  <td>
                    {r.level === "Mandatory" ? (
                      <span className="e-badge e-badge-danger">
                        <ShieldAlert size={12} /> Mandatory
                      </span>
                    ) : (
                      <span className="e-badge-warn">Advisory</span>
                    )}
                  </td>
                  <td>{r.reason}</td>
                  <td>
                    <span
                      className={
                        r.status === "Active"
                          ? "e-badge e-badge-success"
                          : "e-badge e-badge-neutral"
                      }
                    >
                      {r.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontSize: "13px", fontWeight: 500 }}>
                      {r.recordedBy}
                    </div>
                    <div className="e-soft" style={{ fontSize: "12px" }}>
                      {r.dateRecorded}
                    </div>
                  </td>
                  <td>
                    <div className="e-row-actions">
                      <Link
                        to={`/employee/restrictions/${r.id}/edit`}
                        className="e-action-icon"
                        title="Edit Restriction"
                        aria-label={`Edit ${r.id}`}
                      >
                        <Pencil size={15} />
                      </Link>
                      <button
                        type="button"
                        className="e-action-icon"
                        title={
                          r.status === "Active" ? "Set Inactive" : "Set Active"
                        }
                        onClick={() => handleToggleStatus(r)}
                      >
                        <Power size={15} />
                      </button>
                      <button
                        type="button"
                        className="e-action-icon is-delete"
                        title="Remove Restriction"
                        onClick={() => handleDelete(r)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Prisoner Quick Profile Popup Modal */}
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
    </div>
  );
}