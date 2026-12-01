import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Pencil,
  RotateCcw,
  UserMinus,
  Wrench,
  CheckCircle2,
  Search,
  X,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { getTankClass, renderCellGenderBadge } from "./CellList";
import { DetailSkeleton } from "../../components/Skeleton";

export default function CellDetails() {
  const { id } = useParams();
  const numericId = Number(id);
  const location = useLocation();
  const fromOccupancy = location.state?.fromOccupancy || null;

  const {
    cells,
    prisoners,
    loading,
    error,
    removePrisonerFromCell,
    bringBackMaintenancePrisoners,
  } = usePrisoners();

  const [showBringBackModal, setShowBringBackModal] = useState(false);
  const [occupantQuery, setOccupantQuery] = useState("");
  const [actionError, setActionError] = useState("");

  const cell = cells.find((c) => Number(c.id) === numericId || String(c.id) === id);

  const backTo = fromOccupancy
    ? "/employee/cells/occupancy"
    : "/employee/cells";
  const backState = fromOccupancy ? fromOccupancy : undefined;
  const backLabel = fromOccupancy
    ? `Back to Occupancy Review (${fromOccupancy.building} → ${fromOccupancy.block})`
    : "Back to Cell List";

  if (loading && !cell) {
    return <DetailSkeleton />;
  }

  if (error && !cell) {
    return (
      <div className="e-page">
        <Link to={backTo} state={backState} className="e-back-link">
          <ArrowLeft size={16} /> {backLabel}
        </Link>
        <div className="e-alert-box is-danger">{error}</div>
      </div>
    );
  }

  if (!cell) {
    return (
      <div className="e-page">
        <p className="e-empty">Cell record "{id}" was not found.</p>
        <Link to={backTo} state={backState} className="e-back-link">
          <ArrowLeft size={16} /> {backLabel}
        </Link>
      </div>
    );
  }

  const displacedPrisoners = prisoners.filter(
    (p) => Number(p.tempMaintenanceFrom) === Number(cell.id)
  );

  const pct =
    cell.capacity > 0
      ? Math.min(100, Math.round((cell.occupants.length / cell.capacity) * 100))
      : 0;

  const q = occupantQuery.trim().toLowerCase();
  const visibleOccupants = cell.occupants.filter((pid) => {
    if (!q) return true;
    const p = prisoners.find((item) => Number(item.id) === Number(pid));
    const hay = `${pid} ${p?.displayId || ""} ${p?.firstName || ""} ${
      p?.lastName || ""
    } ${p?.offense || ""} ${p?.classification || ""}`.toLowerCase();
    return hay.includes(q);
  });

  async function handleRemoveOccupant(prisoner) {
    setActionError("");
    const ok = window.confirm(
      `Remove ${prisoner.firstName} ${prisoner.lastName} (${prisoner.displayId || prisoner.id}) from ${cell.displayId || cell.id}?`
    );
    if (ok) {
      const res = await removePrisonerFromCell(
        prisoner.id,
        `Removed from ${cell.displayId || cell.id} via Cell Details`
      );
      if (!res?.ok) setActionError(res?.error || "Failed to remove occupant.");
    }
  }

  async function handleConfirmBringBack() {
    setActionError("");
    const res = await bringBackMaintenancePrisoners(
      cell.id,
      displacedPrisoners.map((p) => p.id)
    );
    if (!res?.ok) {
      setActionError(res?.error || "Failed to complete maintenance return.");
      return;
    }
    setShowBringBackModal(false);
  }

  return (
    <div className="e-page">
      <Link to={backTo} state={backState} className="e-back-link">
        <ArrowLeft size={16} /> {backLabel}
      </Link>

      <div className="e-head-row">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span>{cell.name}</span>
            {renderCellGenderBadge(cell.gender)}
          </h1>
          <p>
            Cell ID: <strong>{cell.displayId || cell.id}</strong> • {cell.classification}{" "}
            Security • Status: <strong>{cell.status}</strong>
          </p>
        </div>

        <div className="e-head-actions">
          {(cell.status === "Maintenance" || displacedPrisoners.length > 0) && (
            <button
              type="button"
              className="e-btn e-btn-primary"
              onClick={() => setShowBringBackModal(true)}
            >
              <RotateCcw size={16} />
              Bring Back Prisoners ({displacedPrisoners.length})
            </button>
          )}
          <Link
            to={`/employee/cells/${cell.id}/edit`}
            className="e-btn e-btn-outline"
          >
            <Pencil size={16} />
            Edit Cell
          </Link>
        </div>
      </div>

      {actionError && (
        <div className="e-alert-box is-danger" role="alert">
          {actionError}
        </div>
      )}

      {cell.status === "Maintenance" && (
        <div className="e-alert-box">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 600,
            }}
          >
            <Wrench size={16} />
            Cell Currently Under Maintenance
          </div>
          <p style={{ margin: "4px 0 0" }}>
            Schedule:{" "}
            <strong>
              {cell.maintenanceStart || "Ongoing"}
              {cell.maintenanceEnd ? ` → ${cell.maintenanceEnd}` : ""}
            </strong>
            .{" "}
            {displacedPrisoners.length > 0
              ? `${displacedPrisoners.length} prisoner(s) are temporarily housed elsewhere and can be returned once maintenance is completed.`
              : "No prisoners are awaiting return."}
          </p>
        </div>
      )}

      <div className="e-detail-grid" style={{ marginBottom: "24px" }}>
        <section className="e-card">
          <h2>Cell Overview & Fill Level</h2>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "20px",
              marginBottom: "16px",
            }}
          >
            <div className={`${getTankClass(cell)} is-lg`}>
              <div
                className="e-cell-liquid"
                style={{
                  height: `${cell.status === "Maintenance" ? 100 : pct}%`,
                }}
              />
              <span className="e-cell-tank-label">
                {cell.status === "Maintenance"
                  ? "MAINT"
                  : `${cell.occupants.length}/${cell.capacity}`}
              </span>
            </div>
            <div>
              <div style={{ fontSize: "18px", fontWeight: 600 }}>
                {cell.occupants.length} / {cell.capacity} Beds Occupied ({pct}%)
              </div>
              <p className="e-soft" style={{ margin: "4px 0 0" }}>
                {cell.isSingleCell
                  ? "Single Occupancy Unit"
                  : "Multi-Occupancy Unit"}
              </p>
            </div>
          </div>

          <dl className="e-dl">
            <div className="e-dl-row">
              <dt>Cell ID</dt>
              <dd>{cell.displayId || cell.id}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Building</dt>
              <dd>{cell.building || "Not assigned"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Block</dt>
              <dd>{cell.block || "Not assigned"}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Security Level</dt>
              <dd>{cell.classification}</dd>
            </div>
            <div className="e-dl-row">
              <dt>Designated For</dt>
              <dd>
                {cell.gender ? renderCellGenderBadge(cell.gender) : "Unspecified"}
              </dd>
            </div>
          </dl>
        </section>

        <section className="e-card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
              marginBottom: "12px",
            }}
          >
            <h2 style={{ margin: 0 }}>
              Assigned Prisoners ({cell.occupants.length})
            </h2>
            {cell.occupants.length > 0 && (
              <div className="e-search-box" style={{ maxWidth: "250px" }}>
                <Search size={15} aria-hidden="true" />
                <input
                  type="text"
                  className="e-input"
                  placeholder="Search assigned inmate..."
                  value={occupantQuery}
                  onChange={(e) => setOccupantQuery(e.target.value)}
                />
              </div>
            )}
          </div>

          {cell.occupants.length === 0 ? (
            <p className="e-empty">
              No prisoners are currently housed in this cell.
            </p>
          ) : visibleOccupants.length === 0 ? (
            <p className="e-empty">
              No assigned prisoner matches "{occupantQuery}".
            </p>
          ) : (
            <ul
              className="e-list"
              style={{ maxHeight: "340px", overflowY: "auto" }}
            >
              {visibleOccupants.map((pid) => {
                const p = prisoners.find((item) => Number(item.id) === Number(pid));
                return (
                  <li
                    key={pid}
                    className="e-row"
                    style={{
                      background: "var(--e-bg)",
                      marginBottom: "8px",
                      border: "1px solid rgba(26,35,126,0.1)",
                    }}
                  >
                    <div>
                      <Link
                        to={`/employee/prisoners/${p?.id ?? pid}`}
                        style={{ fontWeight: 600, color: "var(--e-indigo)" }}
                      >
                        {p?.displayId || pid} —{" "}
                        {p ? `${p.firstName} ${p.lastName}` : "Unknown"}
                      </Link>
                      {p && (
                        <div className="e-soft" style={{ fontSize: "12px" }}>
                          {p.offense || p.prisonerCategory || "Detained"} • {p.classification}
                          {p.tempMaintenanceFrom &&
                            ` • Temp from ${p.tempMaintenanceFrom}`}
                        </div>
                      )}
                    </div>

                    {p && (
                      <button
                        type="button"
                        className="e-btn e-btn-danger"
                        style={{ padding: "6px 12px", fontSize: "12px" }}
                        onClick={() => handleRemoveOccupant(p)}
                      >
                        <UserMinus size={14} />
                        Remove
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {showBringBackModal && (
        <div
          className="e-modal-backdrop"
          onClick={() => setShowBringBackModal(false)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Bring Back Prisoners Comparison"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Complete Maintenance & Return Prisoners</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Review displaced inmates before finalizing their return to{" "}
                  <strong>{cell.displayId || cell.id}</strong>
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close modal"
                onClick={() => setShowBringBackModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="e-detail-grid" style={{ marginBottom: "16px" }}>
              <div className="e-card">
                <div className="e-stat-value" style={{ fontSize: "30px" }}>
                  {displacedPrisoners.length}
                </div>
                <div className="e-stat-label">Temporarily Transferred</div>
              </div>
              <div className="e-card">
                <div className="e-stat-value" style={{ fontSize: "30px" }}>
                  {Math.min(
                    displacedPrisoners.length,
                    Math.max(0, cell.capacity - cell.occupants.length)
                  )}
                </div>
                <div className="e-stat-label">Returning to {cell.displayId || cell.id}</div>
              </div>
            </div>

            {displacedPrisoners.length === 0 ? (
              <p className="e-empty" style={{ marginBottom: "16px" }}>
                No prisoners are currently marked as temporarily transferred
                from {cell.displayId || cell.id}. Confirming will set {cell.displayId || cell.id} back to
                Available.
              </p>
            ) : (
              <div className="e-table-wrap" style={{ marginBottom: "16px" }}>
                <table className="e-table">
                  <thead>
                    <tr>
                      <th>Prisoner ID</th>
                      <th>Surname</th>
                      <th>Temp Location</th>
                      <th>Return Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displacedPrisoners.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.displayId || p.id}</strong>
                        </td>
                        <td>{p.lastName}</td>
                        <td>{p.currentCell || "Unassigned"}</td>
                        <td>
                          <strong>{cell.displayId || cell.id}</strong>
                        </td>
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
                onClick={handleConfirmBringBack}
              >
                <CheckCircle2 size={16} />
                Confirm & Bring Back Prisoners
              </button>
              <button
                type="button"
                className="e-btn e-btn-outline"
                onClick={() => setShowBringBackModal(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}