import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, Ban, Camera, ArrowUpRight, X } from "lucide-react";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";
import { TableSkeleton } from "../../components/Skeleton";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";

const PAGE_SIZE = 10;

export default function RestrictionList() {
  const {
    restrictions,
    prisoners,
    cells,
    loading,
    error,
    deleteRestriction,
  } = usePrisoners();

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 180);
  const [statusFilter, setStatusFilter] = useState("Active");
  const [page, setPage] = useState(1);
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);

  const prisonerMap = useMemo(() => {
    const map = new Map();
    prisoners.forEach((p) => map.set(Number(p.prisonerID ?? p.id), p));
    return map;
  }, [prisoners]);

  const previewPrisoner = useMemo(() => {
    if (previewPrisonerId == null) return null;
    return (
      prisoners.find(
        (p) =>
          Number(p.id) === Number(previewPrisonerId) ||
          Number(p.prisonerID) === Number(previewPrisonerId)
      ) || null
    );
  }, [prisoners, previewPrisonerId]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return restrictions.filter((r) => {
      const isActive = r.isActive !== false && r.status !== "Inactive";
      if (statusFilter === "Active" && !isActive) return false;
      if (statusFilter === "Inactive" && isActive) return false;

      if (!q) return true;
      const p1 = prisonerMap.get(Number(r.prisonerID1));
      const p2 = prisonerMap.get(Number(r.prisonerID2));
      const label1 = p1
        ? `${p1.displayId} ${p1.firstName} ${p1.lastName}`.toLowerCase()
        : `p-${r.prisonerID1}`;
      const label2 = p2
        ? `${p2.displayId} ${p2.firstName} ${p2.lastName}`.toLowerCase()
        : `p-${r.prisonerID2}`;

      return (
        String(r.displayId || r.restrictionID).toLowerCase().includes(q) ||
        label1.includes(q) ||
        label2.includes(q) ||
        String(r.reason || "").toLowerCase().includes(q)
      );
    });
  }, [restrictions, debouncedQuery, statusFilter, prisonerMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  async function handleDeactivate(rule) {
    setActionMsg("");
    setActionErr("");
    const res = await deleteRestriction(rule.restrictionID);
    if (res.ok) {
      setActionMsg(`Deactivated restriction ${rule.displayId || `#${rule.restrictionID}`}.`);
    } else {
      setActionErr(res.error);
    }
  }

  function renderPrisonerButton(prisonerId) {
    const numId = Number(prisonerId);
    const p = prisonerMap.get(numId);
    const label = p
      ? `${p.displayId || p.id} — ${p.firstName} ${p.lastName}`
      : formatDisplayId("P", numId);

    return (
      <button
        type="button"
        onClick={() => setPreviewPrisonerId(p ? p.id : numId)}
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
        {label}
      </button>
    );
  }

  const assignedCell = previewPrisoner?.currentCell
    ? cells.find((c) => Number(c.id) === Number(previewPrisoner.currentCell))
    : null;

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Separation Restrictions</h1>
          <p>
            Tabular view of prisoner separation rules ({filtered.length} matching).
          </p>
        </div>
        <div className="e-head-actions">
          <Link to="/employee/restrictions/new" className="e-btn e-btn-primary">
            <Plus size={15} />
            <span>New Restriction</span>
          </Link>
        </div>
      </div>

      {actionMsg && (
        <div className="e-alert-box" style={{ marginBottom: 14 }}>
          {actionMsg}
        </div>
      )}
      {(error || actionErr) && (
        <div className="e-alert-box is-danger" style={{ marginBottom: 14 }}>
          {actionErr || error}
        </div>
      )}

      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search restriction ID, inmate names, or reason..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter restriction status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="Active">Active Only</option>
          <option value="Inactive">Inactive Only</option>
          <option value="All">All Records</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Restriction ID</th>
              <th>Inmate 1</th>
              <th>Inmate 2</th>
              <th>Reason</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && restrictions.length === 0 ? (
              <TableSkeleton rows={8} cols={6} />
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 32 }}>
                  No separation restrictions match your filter.
                </td>
              </tr>
            ) : (
              paginated.map((r) => {
                const isActive = r.isActive !== false && r.status !== "Inactive";
                return (
                  <tr key={r.restrictionID}>
                    <td style={{ fontWeight: 600 }}>
                      {r.displayId || `#${r.restrictionID}`}
                    </td>
                    <td>{renderPrisonerButton(r.prisonerID1)}</td>
                    <td>{renderPrisonerButton(r.prisonerID2)}</td>
                    <td>{r.reason || "—"}</td>
                    <td>
                      <span
                        className={
                          isActive ? "e-badge e-badge-danger" : "e-badge e-badge-neutral"
                        }
                      >
                        {isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <div className="e-row-actions">
                        {isActive ? (
                          <button
                            type="button"
                            className="e-action-icon e-action-btn is-delete"
                            onClick={() => handleDeactivate(r)}
                          >
                            <Ban size={14} />
                            <span>Deactivate</span>
                          </button>
                        ) : (
                          <span className="e-soft">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="e-pagination">
        <span>
          Showing {filtered.length === 0 ? 0 : startIndex + 1}–
          {Math.min(startIndex + PAGE_SIZE, filtered.length)} of {filtered.length} rows
        </span>
        <div className="e-page-btns">
          <button
            type="button"
            className="e-btn e-btn-outline"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <button
            type="button"
            className="e-btn e-btn-outline"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      </div>

      {previewPrisoner && (
        <div
          className="e-modal-backdrop"
          onClick={() => setPreviewPrisonerId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Inmate Details Preview"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>
                  {previewPrisoner.firstName} {previewPrisoner.lastName}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Prisoner Details Preview • {previewPrisoner.displayId || previewPrisoner.id}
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
                <span>{previewPrisoner.displayId || previewPrisoner.id}</span>
              </div>

              <dl className="e-dl" style={{ flex: 1 }}>
                <div className="e-dl-row">
                  <dt>Case Number</dt>
                  <dd>{previewPrisoner.caseNumber || "—"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Current Cell</dt>
                  <dd>
                    {assignedCell
                      ? `${assignedCell.displayId || assignedCell.id} (${assignedCell.name})`
                      : previewPrisoner.currentCell
                      ? formatDisplayId("C", previewPrisoner.currentCell)
                      : "Unassigned"}
                  </dd>
                </div>
                <div className="e-dl-row">
                  <dt>Primary Offense</dt>
                  <dd>{previewPrisoner.offense || "—"}</dd>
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
                className="e-btn e-btn-primary"
                onClick={() => setPreviewPrisonerId(null)}
              >
                Open Full Prisoner Details <ArrowUpRight size={15} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-outline"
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