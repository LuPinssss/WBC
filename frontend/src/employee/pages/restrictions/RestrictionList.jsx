import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  ShieldAlert,
  Power,
  AlertTriangle,
  Camera,
  X,
  ArrowUpRight,
  ArrowUpDown,
  ArrowRightLeft,
} from "lucide-react";
import {
  usePrisoners,
  isClassificationCompatible,
} from "../../data/PrisonerContext";

export default function RestrictionList() {
  const {
    restrictions,
    prisoners,
    cells,
    deleteRestriction,
    movePrisonerToCell,
  } = usePrisoners();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active");
  const [levelFilter, setLevelFilter] = useState("All");
  const [sortOrder, setSortOrder] = useState("newest");
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [deactivatingId, setDeactivatingId] = useState(null);

  const [resolveConflict, setResolveConflict] = useState(null);
  const [selectedMoverId, setSelectedMoverId] = useState("");
  const [targetCellId, setTargetCellId] = useState("");

  const previewPrisoner = useMemo(
    () => prisoners.find((p) => Number(p.id) === Number(previewPrisonerId)) || null,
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
      const pA = prisoners.find((p) => Number(p.id) === Number(r.prisonerA));
      const pB = prisoners.find((p) => Number(p.id) === Number(r.prisonerB));
      const text = `${r.id} ${r.displayId || ""} ${r.prisonerA} ${r.prisonerB} ${
        pA?.displayId || ""
      } ${pB?.displayId || ""} ${pA?.firstName || ""} ${pA?.lastName || ""} ${
        pB?.firstName || ""
      } ${pB?.lastName || ""} ${r.reason}`.toLowerCase();

      const matchesQuery = !q || text.includes(q);
      const matchesStatus =
        statusFilter === "All" || r.status === statusFilter;
      const matchesLevel = levelFilter === "All" || r.level === levelFilter;
      return matchesQuery && matchesStatus && matchesLevel;
    });

    return sortOrder === "oldest" ? [...list].reverse() : list;
  }, [restrictions, prisoners, query, statusFilter, levelFilter, sortOrder]);

  function formatPrisonerLabel(pid) {
    const p = prisoners.find((item) => Number(item.id) === Number(pid));
    const labelId = p?.displayId || pid;
    return p ? `${labelId} (${p.firstName} ${p.lastName})` : String(labelId);
  }

  async function handleDeactivate(rule) {
    if (deactivatingId) return;
    setActionError("");
    setDeactivatingId(rule.id);
    try {
      const res = await deleteRestriction(rule.id, "Deactivated via Employee UI");
      if (!res?.ok) {
        setActionError(res?.error || "Failed to deactivate restriction.");
      }
    } finally {
      setDeactivatingId(null);
    }
  }

  function openResolveModal(conflict) {
    setResolveConflict(conflict);
    setSelectedMoverId(conflict.prisonerB);
    setTargetCellId("");
  }

  const moverPrisoner = prisoners.find((p) => Number(p.id) === Number(selectedMoverId));
  const eligibleCells =
    resolveConflict && moverPrisoner
      ? cells.filter(
          (c) =>
            !c.isTempHolding &&
            Number(c.id) !== Number(resolveConflict.cellId) &&
            c.status !== "Maintenance" &&
            c.occupants.length < c.capacity &&
            isClassificationCompatible(
              moverPrisoner.classification,
              c.classification
            ) &&
            !c.occupants.some((occId) =>
              restrictions.some(
                (r) =>
                  r.status === "Active" &&
                  ((r.prisonerA === moverPrisoner.id && r.prisonerB === occId) ||
                    (r.prisonerB === moverPrisoner.id && r.prisonerA === occId))
              )
            )
        )
      : [];

  async function handleConfirmResolve() {
    if (!resolveConflict || !moverPrisoner || !targetCellId) return;
    const otherId =
      Number(selectedMoverId) === Number(resolveConflict.prisonerA)
        ? resolveConflict.prisonerB
        : resolveConflict.prisonerA;
    const res = await movePrisonerToCell(
      moverPrisoner.id,
      targetCellId,
      `Separated from ${otherId} (${resolveConflict.displayId || resolveConflict.id}) via Separation Restrictions`
    );
    if (res?.ok) {
      setResolveConflict(null);
      setTargetCellId("");
    }
  }

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Separation Restrictions</h1>
          <p>
            Manage two-way inmate separation rules ({filtered.length} shown •{" "}
            {restrictions.length} total).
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
            {sortOrder === "newest"
              ? "Order: Newest First"
              : "Order: Oldest First"}
          </button>

          <Link to="/employee/restrictions/new" className="e-btn e-btn-primary">
            <Plus size={18} />
            Log New Restriction
          </Link>
        </div>
      </div>

      {actionError && (
        <div className="e-alert-box is-danger" role="alert">
          {actionError}
        </div>
      )}

      {sameCellConflicts.length > 0 && (
        <div className="e-alert-box is-danger" role="alert">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 600,
            }}
          >
            <AlertTriangle size={18} />
            {sameCellConflicts.length} Active Same-Cell Conflict(s) Detected
          </div>
          {sameCellConflicts.map((c) => (
            <div
              key={c.id}
              style={{
                marginTop: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <span>
                Cell <strong>{c.cellId}</strong> ({c.cellName}) houses
                restricted pair <strong>{c.prisonerA}</strong> and{" "}
                <strong>{c.prisonerB}</strong> ({c.displayId || c.id}).
              </span>
              <button
                type="button"
                className="e-btn e-btn-danger"
                style={{ padding: "5px 12px", fontSize: "12px" }}
                onClick={() => openResolveModal(c)}
              >
                <ArrowRightLeft size={14} />
                Resolve
              </button>
            </div>
          ))}
        </div>
      )}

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
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="All">All Statuses</option>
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
                  <td style={{ fontWeight: 600 }}>{r.displayId || r.id}</td>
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
                      {r.status === "Active" ? (
                        <button
                          type="button"
                          className="e-action-icon e-action-btn"
                          aria-label={`Deactivate ${r.displayId || r.id}`}
                          disabled={deactivatingId === r.id}
                          onClick={() => handleDeactivate(r)}
                        >
                          <Power size={15} />{" "}
                          {deactivatingId === r.id ? "Deactivating..." : "Deactivate"}
                        </button>
                      ) : (
                        <span className="e-soft" style={{ fontSize: "12px" }}>
                          —
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {resolveConflict && (
        <div
          className="e-modal-backdrop"
          onClick={() => setResolveConflict(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Resolve Same-Cell Conflict"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <AlertTriangle size={20} color="#C62828" />
                  Resolve Same-Cell Conflict ({resolveConflict.displayId || resolveConflict.id})
                </h2>
                <p className="e-soft" style={{ margin: "4px 0 0" }}>
                  Move either <strong>{resolveConflict.prisonerA}</strong> or{" "}
                  <strong>{resolveConflict.prisonerB}</strong> out of{" "}
                  <strong>
                    {resolveConflict.cellId} ({resolveConflict.cellName})
                  </strong>
                  .
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setResolveConflict(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="e-field" style={{ marginBottom: "14px" }}>
              <label htmlFor="resolveMoverSelect">
                Select Prisoner to Transfer Out of {resolveConflict.cellId}
              </label>
              <select
                id="resolveMoverSelect"
                className="e-select"
                value={selectedMoverId}
                onChange={(e) => {
                  setSelectedMoverId(e.target.value);
                  setTargetCellId("");
                }}
              >
                {[resolveConflict.prisonerA, resolveConflict.prisonerB].map(
                  (pid) => {
                    const p = prisoners.find((item) => Number(item.id) === Number(pid));
                    return (
                      <option key={pid} value={pid}>
                        {p?.displayId || pid} —{" "}
                        {p ? `${p.firstName} ${p.lastName}` : pid} (
                        {p?.classification} Security)
                      </option>
                    );
                  }
                )}
              </select>
            </div>

            {eligibleCells.length > 0 ? (
              <>
                <div className="e-field" style={{ marginBottom: "18px" }}>
                  <label htmlFor="resolveTargetCell">
                    Select Compatible Destination Cell (
                    {moverPrisoner?.classification} Security)
                  </label>
                  <select
                    id="resolveTargetCell"
                    className="e-select"
                    value={targetCellId}
                    onChange={(e) => setTargetCellId(e.target.value)}
                  >
                    <option value="">
                      Choose an available compatible cell...
                    </option>
                    {eligibleCells.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.displayId || c.id} — {c.name} ({c.classification} •{" "}
                        {c.occupants.length}/{c.capacity} occupied)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="e-head-actions">
                  <button
                    type="button"
                    className="e-btn e-btn-primary"
                    disabled={!targetCellId}
                    onClick={handleConfirmResolve}
                  >
                    <ArrowRightLeft size={16} />
                    Move Prisoner to Selected Cell
                  </button>
                  <button
                    type="button"
                    className="e-btn e-btn-outline"
                    onClick={() => setResolveConflict(null)}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="e-alert-box is-danger">
                  <strong>No Compatible Available Cell Found:</strong> No open
                  cells currently match{" "}
                  <strong>{moverPrisoner?.classification} Security</strong> for{" "}
                  <strong>
                    {moverPrisoner?.firstName} {moverPrisoner?.lastName}
                  </strong>
                  . Create a new compatible cell in Cell Management first.
                </div>
                <div className="e-head-actions">
                  <Link
                    to="/employee/cells/new"
                    className="e-btn e-btn-primary"
                    onClick={() => setResolveConflict(null)}
                  >
                    <Plus size={16} />
                    Go to Add New Cell
                  </Link>
                  <button
                    type="button"
                    className="e-btn e-btn-outline"
                    onClick={() => setResolveConflict(null)}
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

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
                  Inmate Quick Profile • {previewPrisoner.displayId || previewPrisoner.id}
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