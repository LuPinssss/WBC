import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, DoorClosed, Plus, UserMinus, UserPlus } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  FilterDropdown,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

const SECURITY_LEVELS = ["Minimum", "Medium", "Maximum", "High"];
const CELL_STATUSES = ["Available", "Maintenance", "Inactive"];

function normalizeCellGender(raw) {
  const v = String(raw ?? "").trim().toLowerCase();
  if (!v) return "";
  if (v === "f" || v.includes("female")) return "Female";
  if (v === "m" || v.includes("male")) return "Male";
  return "";
}

function renderSaGenderBadge(gender) {
  if (gender === "Female") {
    return <span className="sa-badge sa-badge-for-female">For Female</span>;
  }
  if (gender === "Male") {
    return <span className="sa-badge sa-badge-male">Male</span>;
  }
  return null;
}

export default function CellManagement({ subView = "cells-records", globalSearch = "", refreshSignal }) {
  const [cells, setCells] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [prisoners, setPrisoners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [occupancyFilter, setOccupancyFilter] = useState("All");

  const [detailCell, setDetailCell] = useState(null);
  const [cellEditorOpen, setCellEditorOpen] = useState(false);
  const [editingCell, setEditingCell] = useState(null);
  const [cellForm, setCellForm] = useState({
    cellNumber: "",
    capacity: 2,
    securityLevel: "Medium",
    cellType: "Standard",
    gender: "Male",
    status: "Available",
  });

  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    prisonerID: "",
    cellID: "",
    remarks: "",
  });

  const [releaseTarget, setReleaseTarget] = useState(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [cRes, aRes, pRes] = await Promise.allSettled([
        wbcApi.cells.getAll(),
        wbcApi.cellAssignments.getAll(),
        wbcApi.prisoners.getAll(),
      ]);
      if (cRes.status === "rejected") throw cRes.reason;

      setCells(unwrapList(cRes.value));
      setAssignments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
      setPrisoners(pRes.status === "fulfilled" ? unwrapList(pRes.value) : []);
    } catch (err) {
      setError(err.message || "Failed to load cell records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const prisonerById = useMemo(() => {
    const map = new Map();
    prisoners.forEach((p) => {
      const id = p.prisonerID ?? p.prisonerId ?? p.id;
      const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${id}`;
      map.set(id, { ...p, _id: id, _name: name });
    });
    return map;
  }, [prisoners]);

  const enrichedCells = useMemo(() => {
    return cells.map((c) => {
      const id = c.cellID ?? c.cellId ?? c.id;
      const cellAssignments = assignments.filter((a) => (a.cellID ?? a.cellId) === id);
      const activeAssignments = cellAssignments.filter((a) => !a.releasedAt && !a.ReleasedAt);
      const currentOccupancy = activeAssignments.length;
      const capacity = Number(c.capacity ?? 0);
      const availableCapacity = Math.max(0, capacity - currentOccupancy);

      let occupancyState = "Available";
      if (String(c.status || "").toLowerCase() === "maintenance") {
        occupancyState = "Maintenance";
      } else if (capacity > 0 && currentOccupancy >= capacity) {
        occupancyState = "Full";
      } else if (currentOccupancy > 0) {
        occupancyState = "Partially Occupied";
      }

      return {
        ...c,
        _id: id,
        _gender: normalizeCellGender(c.gender ?? c.Gender ?? c.cellType ?? c.CellType),
        _activeAssignments: activeAssignments,
        _historyAssignments: cellAssignments,
        _currentOccupancy: currentOccupancy,
        _availableCapacity: availableCapacity,
        _occupancyState: occupancyState,
      };
    });
  }, [cells, assignments]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredCells = useMemo(() => {
    return enrichedCells.filter((c) => {
      if (subView === "cells-availability" && (c._availableCapacity <= 0 || String(c.status).toLowerCase() !== "available")) {
        return false;
      }
      if (statusFilter !== "All" && String(c.status || "").toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (occupancyFilter !== "All" && c._occupancyState !== occupancyFilter) {
        return false;
      }
      if (effectiveSearch) {
        const hay = `${c._id} ${c.cellNumber || ""} ${c.securityLevel || ""} ${c.cellType || ""} ${c._occupancyState}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [enrichedCells, statusFilter, occupancyFilter, effectiveSearch, subView]);

  const openCreateCell = () => {
    setEditingCell(null);
    setCellForm({
      cellNumber: "",
      capacity: 2,
      securityLevel: "Medium",
      cellType: "Standard",
      gender: "Male",
      status: "Available",
    });
    setFormError("");
    setCellEditorOpen(true);
  };

  const openEditCell = (c) => {
    setEditingCell(c);
    setCellForm({
      cellNumber: c.cellNumber || "",
      capacity: Number(c.capacity ?? 2),
      securityLevel: c.securityLevel || "Medium",
      cellType: c.cellType || "Standard",
      gender: c._gender === "Female" ? "Female" : "Male",
      status: c.status || "Available",
    });
    setFormError("");
    setCellEditorOpen(true);
  };

  const handleSaveCell = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!cellForm.cellNumber.trim() || Number(cellForm.capacity) <= 0) {
      setFormError("Cell number and a positive capacity (> 0) are required.");
      return;
    }
    if (editingCell && Number(cellForm.capacity) < editingCell._currentOccupancy) {
      setFormError(
        `Cannot reduce capacity below current active occupancy (${editingCell._currentOccupancy}).`
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...cellForm,
        cellNumber: cellForm.cellNumber.trim(),
        capacity: Number(cellForm.capacity),
      };
      if (editingCell) {
        await wbcApi.cells.update(editingCell._id, payload);
        setNotice(`Updated cell ${payload.cellNumber}.`);
      } else {
        await wbcApi.cells.create(payload);
        setNotice(`Created cell ${payload.cellNumber}.`);
      }
      setCellEditorOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Failed to save cell record.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAssignment = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!assignForm.prisonerID || !assignForm.cellID) {
      setFormError("Select both a prisoner and a target cell.");
      return;
    }
    setSaving(true);
    try {
      await wbcApi.cellAssignments.create({
        prisonerID: Number(assignForm.prisonerID),
        cellID: Number(assignForm.cellID),
        remarks: assignForm.remarks.trim() || undefined,
      });
      setNotice("Prisoner assigned to cell successfully.");
      setAssignModalOpen(false);
      setAssignForm({ prisonerID: "", cellID: "", remarks: "" });
      await loadData();
    } catch (err) {
      // Backend enforces capacity, security level compatibility, active assignment uniqueness, and separation restrictions
      setFormError(err.message || "Assignment rejected by backend safety checks.");
    } finally {
      setSaving(false);
    }
  };

  const handleReleaseAssignment = async () => {
    if (!releaseTarget) return;
    setSaving(true);
    try {
      const aid = releaseTarget.assignmentID ?? releaseTarget.assignmentId;
      await wbcApi.cellAssignments.release(aid, { remarks: "Released via Super Admin Console" });
      setNotice(`Released assignment #${aid}.`);
      setReleaseTarget(null);
      setDetailCell(null);
      await loadData();
    } catch (err) {
      setError(err.message || "Failed to release cell assignment.");
      setReleaseTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sa-stack">
      {notice && (
        <div className="sa-banner sa-banner-success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")}>
            ×
          </button>
        </div>
      )}

      {/* Occupancy Summary Bar */}
      <div className="sa-mini-stats">
        <div>
          <span>Total Configured Cells</span>
          <strong>{enrichedCells.length}</strong>
        </div>
        <div>
          <span>Available (0 Occupants)</span>
          <strong>{enrichedCells.filter((c) => c._occupancyState === "Available").length}</strong>
        </div>
        <div>
          <span>Partially Occupied</span>
          <strong>{enrichedCells.filter((c) => c._occupancyState === "Partially Occupied").length}</strong>
        </div>
        <div>
          <span>Full Capacity</span>
          <strong>{enrichedCells.filter((c) => c._occupancyState === "Full").length}</strong>
        </div>
      </div>

      {/* Active Cell Assignments table when viewing Cell Assignments sub-route */}
      {subView === "cells-assignments" && (
        <div className="sa-card">
          <div className="sa-card-header">
            <div>
              <h3>Active Cell Assignments (ReleasedAt IS NULL)</h3>
              <p className="sa-card-sub">
                Enforced with unique active prisoner index (<code>UQ_Active_Prisoner</code>) and row locking.
              </p>
            </div>
            <button
              type="button"
              className="sa-btn sa-btn-primary"
              onClick={() => {
                setAssignForm({ prisonerID: "", cellID: "", remarks: "" });
                setFormError("");
                setAssignModalOpen(true);
              }}
            >
              <UserPlus size={16} /> Assign Prisoner to Cell
            </button>
          </div>

          <DataTable
            loading={loading}
            error={error}
            onRetry={loadData}
            rows={assignments.filter((a) => !a.releasedAt && !a.ReleasedAt)}
            keyField={(a, i) => a.assignmentID ?? a.assignmentId ?? i}
            emptyTitle="No active cell assignments"
            columns={[
              { key: "assignmentID", header: "Assignment ID", render: (a) => `#${a.assignmentID ?? a.assignmentId}` },
              {
                key: "prisonerID",
                header: "Prisoner",
                render: (a) => {
                  const pid = a.prisonerID ?? a.prisonerId;
                  const p = prisonerById.get(pid);
                  return <strong>{p ? `${p._name} (#${pid})` : `Prisoner #${pid}`}</strong>;
                },
              },
              {
                key: "cellID",
                header: "Cell",
                render: (a) => {
                  const cid = a.cellID ?? a.cellId;
                  const c = enrichedCells.find((x) => x._id === cid);
                  return c ? `${c.cellNumber} (#${cid})` : `Cell #${cid}`;
                },
              },
              {
                key: "assignedAt",
                header: "Assigned At",
                render: (a) => (a.assignedAt ? new Date(a.assignedAt).toLocaleString() : "—"),
              },
              { key: "remarks", header: "Remarks", render: (a) => a.remarks || "—" },
              {
                key: "actions",
                header: "Action",
                render: (a) => (
                  <button
                    type="button"
                    className="sa-btn sa-btn-danger-outline"
                    onClick={() => setReleaseTarget(a)}
                  >
                    <UserMinus size={14} /> Release
                  </button>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Main Cell Directory */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              {subView === "cells-occupancy"
                ? "Cell Occupancy Visualization"
                : subView === "cells-availability"
                ? "Available Cells & Open Capacity"
                : "Cell Records & Capacity Directory"}
            </h3>
            <p className="sa-card-sub">
              Occupancy is calculated directly from active cell assignments, never inferred from prisoner status.
            </p>
          </div>
          <div className="sa-row-actions">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => {
                setAssignForm({ prisonerID: "", cellID: "", remarks: "" });
                setFormError("");
                setAssignModalOpen(true);
              }}
            >
              <UserPlus size={16} /> Assign Prisoner
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateCell}>
              <Plus size={16} /> Add Cell
            </button>
          </div>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search cell number, security level, or type..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Occupancy"
              value={occupancyFilter}
              onChange={setOccupancyFilter}
              options={["All", "Available", "Partially Occupied", "Full", "Maintenance"]}
            />
            <FilterDropdown
              label="Record Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={["All", ...CELL_STATUSES]}
            />
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={filteredCells}
          keyField="_id"
          emptyTitle="No cells match your filter criteria"
          columns={[
            {
              key: "cellNumber",
              header: "Cell Number",
              render: (c) => (
                <div className="sa-inline-badges">
                  <Building2 size={15} className="sa-text-primary" />
                  <strong>{c.cellNumber || `Cell #${c._id}`}</strong>
                  {renderSaGenderBadge(c._gender)}
                </div>
              ),
            },
            {
              key: "securityLevel",
              header: "Security Level",
              render: (c) => <StatusBadge status={c.securityLevel || "Medium"} />,
            },
            {
              key: "occupancyMeter",
              header: "Occupancy & Capacity",
              render: (c) => {
                const pct = c.capacity > 0 ? Math.min(100, Math.round((c._currentOccupancy / c.capacity) * 100)) : 0;
                return (
                  <div className="sa-meter-cell">
                    <div className="sa-meter-top">
                      <span>
                        <strong>{c._currentOccupancy}</strong> / {c.capacity} occupied
                      </span>
                      <span className="sa-muted-xs">({c._availableCapacity} free)</span>
                    </div>
                    <div className="sa-hbar-track">
                      <div
                        className={`sa-hbar-fill ${
                          c._occupancyState === "Full"
                            ? "sa-occ-full"
                            : c._occupancyState === "Partially Occupied"
                            ? "sa-occ-partial"
                            : "sa-occ-avail"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              },
            },
            {
              key: "_occupancyState",
              header: "Occupancy State",
              render: (c) => <StatusBadge status={c._occupancyState} />,
            },
            {
              key: "status",
              header: "Operational Status",
              render: (c) => <StatusBadge status={c.status || "Available"} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (c) => (
                <div className="sa-row-actions">
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => setDetailCell(c)}
                  >
                    Occupants & History
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => openEditCell(c)}
                  >
                    Edit
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Cell Details & Assigned Prisoners Modal */}
      <DetailsModal
        open={!!detailCell}
        wide
        title={`Cell ${detailCell?.cellNumber || ""}`}
        subtitle={`Security Level: ${detailCell?.securityLevel || "—"} · Gender: ${detailCell?._gender === "Female" ? "For Female" : detailCell?._gender || "Unspecified"} · Capacity: ${detailCell?._currentOccupancy ?? 0}/${detailCell?.capacity ?? 0}`}
        onClose={() => setDetailCell(null)}
        footer={
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => setDetailCell(null)}
          >
            Close
          </button>
        }
      >
        {detailCell && (
          <div className="sa-stack">
            <h4>Currently Assigned Prisoners ({detailCell._activeAssignments.length})</h4>
            {detailCell._activeAssignments.length === 0 ? (
              <p className="sa-muted-xs">No active prisoners assigned to this cell.</p>
            ) : (
              <div className="sa-stack-sm">
                {detailCell._activeAssignments.map((a) => {
                  const pid = a.prisonerID ?? a.prisonerId;
                  const p = prisonerById.get(pid);
                  return (
                    <div key={a.assignmentID ?? pid} className="sa-list-card">
                      <div>
                        <strong>{p ? p._name : `Prisoner #${pid}`}</strong>
                        <div className="sa-muted-xs">
                          Prisoner #{pid} · Assigned{" "}
                          {a.assignedAt ? new Date(a.assignedAt).toLocaleString() : "—"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="sa-btn sa-btn-danger-outline"
                        onClick={() => setReleaseTarget(a)}
                      >
                        <DoorClosed size={14} /> Release Prisoner
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <h4>Assignment History ({detailCell._historyAssignments.length})</h4>
            {detailCell._historyAssignments.length === 0 ? (
              <p className="sa-muted-xs">No assignment history recorded for this cell.</p>
            ) : (
              <ul className="sa-simple-list">
                {detailCell._historyAssignments.map((a, idx) => {
                  const pid = a.prisonerID ?? a.prisonerId;
                  const p = prisonerById.get(pid);
                  return (
                    <li key={a.assignmentID ?? idx}>
                      <strong>{p ? p._name : `Prisoner #${pid}`}</strong> — Assigned:{" "}
                      {a.assignedAt ? new Date(a.assignedAt).toLocaleString() : "—"} ·{" "}
                      {a.releasedAt
                        ? `Released: ${new Date(a.releasedAt).toLocaleString()}`
                        : "Active"}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </DetailsModal>

      {/* Create / Edit Cell Modal */}
      <DetailsModal
        open={cellEditorOpen}
        title={editingCell ? `Edit Cell ${editingCell.cellNumber}` : "Create New Cell"}
        subtitle="CellsController enforces capacity > 0 and prevents deactivating occupied cells."
        onClose={() => setCellEditorOpen(false)}
      >
        <form onSubmit={handleSaveCell} className="sa-form">
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Cell Number *</span>
              <input
                type="text"
                required
                value={cellForm.cellNumber}
                onChange={(e) => setCellForm({ ...cellForm, cellNumber: e.target.value })}
                placeholder="e.g., B-204"
              />
            </label>
            <label className="sa-field">
              <span>Capacity *</span>
              <input
                type="number"
                min={1}
                required
                value={cellForm.capacity}
                onChange={(e) => setCellForm({ ...cellForm, capacity: e.target.value })}
              />
            </label>
          </div>
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Security Level *</span>
              <select
                value={cellForm.securityLevel}
                onChange={(e) => setCellForm({ ...cellForm, securityLevel: e.target.value })}
              >
                {SECURITY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </label>
            <label className="sa-field">
              <span>Cell Type</span>
              <input
                type="text"
                value={cellForm.cellType}
                onChange={(e) => setCellForm({ ...cellForm, cellType: e.target.value })}
                placeholder="Standard / Isolation / Medical"
              />
            </label>
          </div>
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Designated Prisoner Gender *</span>
              <select
                value={cellForm.gender}
                disabled={Boolean(editingCell && editingCell._currentOccupancy > 0 && editingCell._gender)}
                onChange={(e) => setCellForm({ ...cellForm, gender: e.target.value })}
              >
                <option value="Male">Male</option>
                <option value="Female">Female (For Female)</option>
              </select>
            </label>
            <label className="sa-field">
              <span>Status</span>
              <select
                value={cellForm.status}
                onChange={(e) => setCellForm({ ...cellForm, status: e.target.value })}
              >
                {CELL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {formError && <div className="sa-form-error">{formError}</div>}

          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setCellEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingCell ? "Save Cell" : "Create Cell"}
            </button>
          </div>
        </form>
      </DetailsModal>

      {/* Assign Prisoner to Cell Modal */}
      <DetailsModal
        open={assignModalOpen}
        title="Assign Prisoner to Cell"
        subtitle="Backend verifies active assignment uniqueness, capacity, security classification, and separation rules."
        onClose={() => setAssignModalOpen(false)}
      >
        <form onSubmit={handleCreateAssignment} className="sa-form">
          <label className="sa-field">
            <span>Select Prisoner *</span>
            <select
              required
              value={assignForm.prisonerID}
              onChange={(e) => setAssignForm({ ...assignForm, prisonerID: e.target.value })}
            >
              <option value="">-- Choose Prisoner --</option>
              {prisoners.map((p) => {
                const pid = p.prisonerID ?? p.prisonerId ?? p.id;
                const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${pid}`;
                return (
                  <option key={pid} value={pid}>
                    #{pid} — {name} ({p.securityClassification || "Medium"})
                  </option>
                );
              })}
            </select>
          </label>
          <label className="sa-field">
            <span>Target Cell *</span>
            <select
              required
              value={assignForm.cellID}
              onChange={(e) => setAssignForm({ ...assignForm, cellID: e.target.value })}
            >
              <option value="">-- Choose Available Cell --</option>
              {enrichedCells.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.cellNumber} — {c.securityLevel} ({c._currentOccupancy}/{c.capacity} occupied · {c._occupancyState})
                </option>
              ))}
            </select>
          </label>
          <label className="sa-field">
            <span>Assignment Remarks</span>
            <input
              type="text"
              value={assignForm.remarks}
              onChange={(e) => setAssignForm({ ...assignForm, remarks: e.target.value })}
              placeholder="Optional intake or transfer note"
            />
          </label>

          {formError && <div className="sa-form-error">{formError}</div>}

          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setAssignModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Validating & Assigning..." : "Confirm Assignment"}
            </button>
          </div>
        </form>
      </DetailsModal>

      {/* Release Confirmation Modal */}
      <ConfirmationModal
        open={!!releaseTarget}
        title="Release Prisoner from Cell?"
        message={`This will stamp ReleasedAt on assignment #${
          releaseTarget?.assignmentID ?? releaseTarget?.assignmentId
        } and free the cell slot.`}
        confirmLabel="Release from Cell"
        variant="danger"
        busy={saving}
        onConfirm={handleReleaseAssignment}
        onCancel={() => setReleaseTarget(null)}
      />
    </div>
  );
}