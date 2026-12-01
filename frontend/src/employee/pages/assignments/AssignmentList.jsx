import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, History, RefreshCw, Camera, ArrowUpRight, X } from "lucide-react";
import { usePrisoners, formatDisplayId } from "../../data/PrisonerContext";
import { TableSkeleton } from "../../components/Skeleton";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";

const PAGE_SIZE = 10;

export default function AssignmentList() {
  const {
    assignments,
    prisoners,
    cells,
    cellHistory,
    loading,
    error,
    refreshAll,
  } = usePrisoners();

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 180);
  const [statusFilter, setStatusFilter] = useState("Active");
  const [page, setPage] = useState(1);
  const [historyPrisonerId, setHistoryPrisonerId] = useState(null);
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);

  const prisonerMap = useMemo(() => {
    const map = new Map();
    prisoners.forEach((p) => map.set(Number(p.prisonerID ?? p.id), p));
    return map;
  }, [prisoners]);

  const cellMap = useMemo(() => {
    const map = new Map();
    cells.forEach((c) => map.set(Number(c.cellID ?? c.id), c));
    return map;
  }, [cells]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      const isActive = !a.releasedAt;
      if (statusFilter === "Active" && !isActive) return false;
      if (statusFilter === "Released" && isActive) return false;

      if (!q) return true;
      const p = prisonerMap.get(Number(a.prisonerID));
      const c = cellMap.get(Number(a.cellID));
      const pLabel = p
        ? `${p.displayId} ${p.firstName} ${p.lastName}`.toLowerCase()
        : `p-${a.prisonerID}`;
      const cLabel = c
        ? `${c.cellNumber || c.name} ${c.building} ${c.block}`.toLowerCase()
        : `c-${a.cellID}`;

      return (
        String(a.assignmentID).includes(q) ||
        pLabel.includes(q) ||
        cLabel.includes(q) ||
        String(a.remarks || "").toLowerCase().includes(q)
      );
    });
  }, [assignments, debouncedQuery, statusFilter, prisonerMap, cellMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  const historyPrisoner = useMemo(() => {
    if (historyPrisonerId == null) return null;
    return prisonerMap.get(Number(historyPrisonerId)) || null;
  }, [historyPrisonerId, prisonerMap]);

  const historyRows = useMemo(() => {
    if (historyPrisonerId == null) return [];
    const numId = Number(historyPrisonerId);
    return cellHistory[numId] || cellHistory[String(numId)] || [];
  }, [historyPrisonerId, cellHistory]);

  const previewPrisoner = useMemo(() => {
    if (previewPrisonerId == null) return null;
    return prisonerMap.get(Number(previewPrisonerId)) || null;
  }, [previewPrisonerId, prisonerMap]);

  const previewCell = previewPrisoner?.currentCell
    ? cellMap.get(Number(previewPrisoner.currentCell))
    : null;

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Cell Assignments</h1>
          <p>
            Tabular view of active & released cell assignments ({filtered.length} matching).
          </p>
        </div>
        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={refreshAll}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <Link to="/employee/assignments/new" className="e-btn e-btn-primary">
            <Plus size={15} />
            <span>Assign / Transfer</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="e-alert-box is-danger" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search assignment ID, prisoner, cell, or remarks..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter assignment status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="Active">Active Only</option>
          <option value="Released">Released Only</option>
          <option value="All">All Records</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Prisoner</th>
              <th>Cell</th>
              <th>Assigned At</th>
              <th>Remarks</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && assignments.length === 0 ? (
              <TableSkeleton rows={8} cols={7} />
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: 32 }}>
                  No assignments match your filter.
                </td>
              </tr>
            ) : (
              paginated.map((a) => {
                const numPid = Number(a.prisonerID);
                const p = prisonerMap.get(numPid);
                const c = cellMap.get(Number(a.cellID));
                const isActive = !a.releasedAt;
                return (
                  <tr key={a.assignmentID}>
                    <td style={{ fontWeight: 600 }}>#{a.assignmentID}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setPreviewPrisonerId(numPid)}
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
                        {p
                          ? `${p.displayId} — ${p.firstName} ${p.lastName}`
                          : formatDisplayId("P", numPid)}
                      </button>
                    </td>
                    <td>
                      {c
                        ? `${c.cellNumber || c.name} (${c.building || "Main"} / ${c.block || "—"})`
                        : formatDisplayId("C", a.cellID)}
                    </td>
                    <td>
                      {a.assignedAt
                        ? String(a.assignedAt).slice(0, 10)
                        : "—"}
                    </td>
                    <td>{a.remarks || "—"}</td>
                    <td>
                      <span
                        className={
                          isActive ? "e-badge e-badge-success" : "e-badge e-badge-neutral"
                        }
                      >
                        {isActive ? "Active" : "Released"}
                      </span>
                    </td>
                    <td>
                      <div className="e-row-actions">
                        <button
                          type="button"
                          className="e-action-icon e-action-btn"
                          onClick={() => setHistoryPrisonerId(numPid)}
                        >
                          <History size={14} />
                          <span>History</span>
                        </button>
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

      {previewPrisonerId != null && (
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
                  {previewPrisoner
                    ? `${previewPrisoner.firstName} ${previewPrisoner.lastName}`
                    : formatDisplayId("P", previewPrisonerId)}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Prisoner Preview • {previewPrisoner?.displayId || formatDisplayId("P", previewPrisonerId)}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close preview modal"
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
                <span>{previewPrisoner?.displayId || formatDisplayId("P", previewPrisonerId)}</span>
              </div>

              <dl className="e-dl" style={{ flex: 1 }}>
                <div className="e-dl-row">
                  <dt>Case Number</dt>
                  <dd>{previewPrisoner?.caseNumber || "—"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Current Cell</dt>
                  <dd>
                    {previewCell
                      ? `${previewCell.displayId || previewCell.id} (${previewCell.name})`
                      : previewPrisoner?.currentCell
                      ? formatDisplayId("C", previewPrisoner.currentCell)
                      : "Unassigned"}
                  </dd>
                </div>
                <div className="e-dl-row">
                  <dt>Primary Offense</dt>
                  <dd>{previewPrisoner?.offense || "—"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Classification</dt>
                  <dd>{previewPrisoner?.classification || "—"} Security</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Custody Status</dt>
                  <dd>{previewPrisoner?.status || "—"}</dd>
                </div>
              </dl>
            </div>

            <div className="e-head-actions">
              <Link
                to={`/employee/prisoners/${previewPrisonerId}`}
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

      {historyPrisonerId != null && (
        <div
          className="e-modal-backdrop"
          onClick={() => setHistoryPrisonerId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Assignment History"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Assignment History</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  {historyPrisoner
                    ? `${historyPrisoner.displayId || historyPrisoner.id} — ${historyPrisoner.firstName} ${historyPrisoner.lastName}`
                    : formatDisplayId("P", historyPrisonerId)}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close history modal"
                onClick={() => setHistoryPrisonerId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="e-table-wrap" style={{ marginBottom: 16 }}>
              <table className="e-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Cell</th>
                    <th>Action & Details</th>
                    <th>Recorded By</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", padding: 20 }}>
                        No assignment history found for this prisoner.
                      </td>
                    </tr>
                  ) : (
                    historyRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.date}</td>
                        <td>{row.cell}</td>
                        <td>{row.action}</td>
                        <td>{row.officer || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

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
    </div>
  );
}