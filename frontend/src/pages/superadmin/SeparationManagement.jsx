import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertOctagon, Plus, Power, RotateCcw, ShieldAlert } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  FilterDropdown,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

export default function SeparationManagement({
  subView = "separation-restrictions",
  globalSearch = "",
  refreshSignal,
}) {
  const [restrictions, setRestrictions] = useState([]);
  const [prisoners, setPrisoners] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [cells, setCells] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [form, setForm] = useState({
    prisonerID1: "",
    prisonerID2: "",
    reason: "",
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rRes, pRes, aRes, cRes] = await Promise.allSettled([
        wbcApi.separationRestrictions.getAll(),
        wbcApi.prisoners.getAll(),
        wbcApi.cellAssignments.getAll(),
        wbcApi.cells.getAll(),
      ]);
      if (rRes.status === "rejected") throw rRes.reason;

      setRestrictions(unwrapList(rRes.value));
      setPrisoners(pRes.status === "fulfilled" ? unwrapList(pRes.value) : []);
      setAssignments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
      setCells(cRes.status === "fulfilled" ? unwrapList(cRes.value) : []);
    } catch (err) {
      setError(err.message || "Failed to load separation restrictions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const prisonerMap = useMemo(() => {
    const map = new Map();
    prisoners.forEach((p) => {
      const id = p.prisonerID ?? p.prisonerId ?? p.id;
      const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${id}`;
      map.set(id, name);
    });
    return map;
  }, [prisoners]);

  const activeCellByPrisoner = useMemo(() => {
    const cellNumMap = new Map();
    cells.forEach((c) => cellNumMap.set(c.cellID ?? c.cellId, c.cellNumber || `Cell #${c.cellID}`));

    const map = new Map();
    assignments
      .filter((a) => !a.releasedAt && !a.ReleasedAt)
      .forEach((a) => {
        const pid = a.prisonerID ?? a.prisonerId;
        const cid = a.cellID ?? a.cellId;
        map.set(pid, { cellId: cid, cellNumber: cellNumMap.get(cid) || `Cell #${cid}` });
      });
    return map;
  }, [assignments, cells]);

  const enrichedRules = useMemo(() => {
    return restrictions.map((r) => {
      const id = r.restrictionID ?? r.restrictionId ?? r.id;
      const p1 = r.prisonerID1 ?? r.prisonerId1;
      const p2 = r.prisonerID2 ?? r.prisonerId2;
      const isActive =
        r.isActive !== undefined ? Boolean(r.isActive) : String(r.status || "Active").toLowerCase() === "active";
      const p1Name = prisonerMap.get(p1) || `Prisoner #${p1}`;
      const p2Name = prisonerMap.get(p2) || `Prisoner #${p2}`;
      const c1 = activeCellByPrisoner.get(p1);
      const c2 = activeCellByPrisoner.get(p2);
      const sameCellConflict = isActive && c1 && c2 && c1.cellId === c2.cellId ? c1.cellNumber : null;

      return {
        ...r,
        _id: id,
        _p1: p1,
        _p2: p2,
        _p1Name: p1Name,
        _p2Name: p2Name,
        _isActive: isActive,
        _conflictCell: sameCellConflict,
      };
    });
  }, [restrictions, prisonerMap, activeCellByPrisoner]);

  const conflicts = useMemo(
    () => enrichedRules.filter((r) => Boolean(r._conflictCell)),
    [enrichedRules]
  );

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredRules = useMemo(() => {
    return enrichedRules.filter((r) => {
      if (subView === "separation-conflicts" && !r._conflictCell) return false;
      if (subView === "separation-history" && r._isActive) return false;
      if (statusFilter === "Active" && !r._isActive) return false;
      if (statusFilter === "Inactive" && r._isActive) return false;
      if (effectiveSearch) {
        const hay = `${r._id} ${r._p1} ${r._p1Name} ${r._p2} ${r._p2Name} ${r.reason || ""}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [enrichedRules, subView, statusFilter, effectiveSearch]);

  const handleSaveRule = async (e) => {
    e.preventDefault();
    setFormError("");
    const p1 = Number(form.prisonerID1);
    const p2 = Number(form.prisonerID2);

    if (!p1 || !p2 || !form.reason.trim()) {
      setFormError("Both prisoners and a separation reason are required.");
      return;
    }
    if (p1 === p2) {
      setFormError("A prisoner cannot have a separation restriction against themselves.");
      return;
    }

    setSaving(true);
    try {
      if (editingRule) {
        await wbcApi.separationRestrictions.update(editingRule._id, {
          reason: form.reason.trim(),
        });
        setNotice(`Updated separation restriction #${editingRule._id}.`);
      } else {
        await wbcApi.separationRestrictions.create({
          prisonerID1: p1,
          prisonerID2: p2,
          reason: form.reason.trim(),
        });
        setNotice(`Created separation restriction between #${p1} and #${p2}.`);
      }
      setEditorOpen(false);
      await loadData();
    } catch (err) {
      // Backend enforces normalized pair uniqueness (UQ_Normalized_Separation_Pair) & blocks if already sharing a cell
      setFormError(err.message || "Failed to save separation restriction.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setSaving(true);
    try {
      if (toggleTarget._isActive) {
        await wbcApi.separationRestrictions.deactivate(toggleTarget._id);
        setNotice(`Deactivated separation restriction #${toggleTarget._id}.`);
      } else {
        await wbcApi.separationRestrictions.reactivate({
          prisonerID1: Number(toggleTarget._p1),
          prisonerID2: Number(toggleTarget._p2),
          reason: toggleTarget.reason || "Reactivated via Super Admin Console",
        });
        setNotice(`Reactivated separation restriction #${toggleTarget._id}.`);
      }
      setToggleTarget(null);
      await loadData();
    } catch (err) {
      setError(err.message || "Failed to update restriction status.");
      setToggleTarget(null);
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

      {/* Critical Same-Cell Conflict Banner */}
      {conflicts.length > 0 && (
        <div className="sa-conflict-banner" role="alert">
          <div className="sa-conflict-head">
            <AlertOctagon size={20} />
            <strong>
              CRITICAL SAFETY ALERT: {conflicts.length} Active Same-Cell Separation Conflict
              {conflicts.length > 1 ? "s" : ""} Detected
            </strong>
          </div>
          <ul className="sa-conflict-list">
            {conflicts.map((c) => (
              <li key={c._id}>
                Restriction <strong>#{c._id}</strong>: <strong>{c._p1Name}</strong> (#{c._p1}) and{" "}
                <strong>{c._p2Name}</strong> (#{c._p2}) are currently co-assigned to{" "}
                <strong>{c._conflictCell}</strong>. Immediate cell reassignment required.
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              {subView === "separation-conflicts"
                ? "Active Same-Cell Conflict Records"
                : subView === "separation-history"
                ? "Deactivated / Historical Restrictions"
                : "Separation Restrictions Registry"}
            </h3>
            <p className="sa-card-sub">
              Normalized prisoner-pair constraints (<code>UQ_Normalized_Separation_Pair</code>) enforced during cell assignments.
            </p>
          </div>
          <button
            type="button"
            className="sa-btn sa-btn-primary"
            onClick={() => {
              setEditingRule(null);
              setForm({ prisonerID1: "", prisonerID2: "", reason: "" });
              setFormError("");
              setEditorOpen(true);
            }}
          >
            <Plus size={16} /> Add Separation Restriction
          </button>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by prisoner name, prisoner ID, or reason..."
          />
          {subView === "separation-restrictions" && (
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={["All", "Active", "Inactive"]}
            />
          )}
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadData}
          rows={filteredRules}
          keyField="_id"
          emptyTitle="No separation restrictions found"
          columns={[
            { key: "_id", header: "Rule ID", render: (r) => <span className="sa-mono">#{r._id}</span> },
            {
              key: "_p1Name",
              header: "Prisoner 1",
              render: (r) => (
                <div>
                  <strong>{r._p1Name}</strong>
                  <div className="sa-muted-xs">ID #{r._p1}</div>
                </div>
              ),
            },
            {
              key: "_p2Name",
              header: "Prisoner 2",
              render: (r) => (
                <div>
                  <strong>{r._p2Name}</strong>
                  <div className="sa-muted-xs">ID #{r._p2}</div>
                </div>
              ),
            },
            { key: "reason", header: "Separation Reason", render: (r) => r.reason || "—" },
            {
              key: "createdAt",
              header: "Created",
              render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—"),
            },
            {
              key: "safety",
              header: "Cell Check",
              render: (r) =>
                r._conflictCell ? (
                  <span className="sa-alert-chip">
                    <ShieldAlert size={13} /> Conflict in {r._conflictCell}
                  </span>
                ) : (
                  <span className="sa-muted-xs">Separated</span>
                ),
            },
            {
              key: "_isActive",
              header: "Status",
              render: (r) => <StatusBadge status={r._isActive ? "Active" : "Inactive"} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (r) => (
                <div className="sa-row-actions">
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => {
                      setEditingRule(r);
                      setForm({
                        prisonerID1: String(r._p1),
                        prisonerID2: String(r._p2),
                        reason: r.reason || "",
                      });
                      setFormError("");
                      setEditorOpen(true);
                    }}
                  >
                    Edit Reason
                  </button>
                  <button
                    type="button"
                    className={`sa-btn ${r._isActive ? "sa-btn-danger-outline" : "sa-btn-ghost"}`}
                    onClick={() => setToggleTarget(r)}
                  >
                    {r._isActive ? (
                      <>
                        <Power size={14} /> Deactivate
                      </>
                    ) : (
                      <>
                        <RotateCcw size={14} /> Reactivate
                      </>
                    )}
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Create / Edit Restriction Modal */}
      <DetailsModal
        open={editorOpen}
        title={
          editingRule
            ? `Update Separation Restriction #${editingRule._id}`
            : "Create Separation Restriction"
        }
        subtitle="Backend prevents self-restrictions, duplicate pairs, and restrictions between prisoners already sharing a cell."
        onClose={() => setEditorOpen(false)}
      >
        <form onSubmit={handleSaveRule} className="sa-form">
          <label className="sa-field">
            <span>First Prisoner *</span>
            <select
              required
              disabled={!!editingRule}
              value={form.prisonerID1}
              onChange={(e) => setForm({ ...form, prisonerID1: e.target.value })}
            >
              <option value="">-- Select Prisoner 1 --</option>
              {prisoners.map((p) => {
                const pid = p.prisonerID ?? p.prisonerId ?? p.id;
                const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${pid}`;
                return (
                  <option key={pid} value={pid}>
                    #{pid} — {name}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="sa-field">
            <span>Second Prisoner *</span>
            <select
              required
              disabled={!!editingRule}
              value={form.prisonerID2}
              onChange={(e) => setForm({ ...form, prisonerID2: e.target.value })}
            >
              <option value="">-- Select Prisoner 2 --</option>
              {prisoners.map((p) => {
                const pid = p.prisonerID ?? p.prisonerId ?? p.id;
                const name = p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${pid}`;
                return (
                  <option key={pid} value={pid}>
                    #{pid} — {name}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="sa-field">
            <span>Separation Reason *</span>
            <textarea
              rows={3}
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Document custodial or security justification..."
            />
          </label>

          {formError && <div className="sa-form-error">{formError}</div>}

          <div className="sa-modal-footer">
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingRule ? "Update Reason" : "Create Restriction"}
            </button>
          </div>
        </form>
      </DetailsModal>

      <ConfirmationModal
        open={!!toggleTarget}
        title={
          toggleTarget?._isActive
            ? "Deactivate Separation Restriction?"
            : "Reactivate Separation Restriction?"
        }
        message={
          toggleTarget?._isActive
            ? `Deactivating rule #${toggleTarget?._id} (${toggleTarget?._p1Name} ↔ ${toggleTarget?._p2Name}) will allow them to be housed in the same cell. This action is recorded in AuditLogs.`
            : `Reactivating rule #${toggleTarget?._id} will re-enforce separation between ${toggleTarget?._p1Name} and ${toggleTarget?._p2Name}.`
        }
        confirmLabel={toggleTarget?._isActive ? "Deactivate Rule" : "Reactivate Rule"}
        variant={toggleTarget?._isActive ? "danger" : "primary"}
        busy={saving}
        onConfirm={handleConfirmToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}