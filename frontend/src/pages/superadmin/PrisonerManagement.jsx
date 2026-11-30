import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, ShieldAlert } from "lucide-react";
import {
  ConfirmationModal,
  DataTable,
  DetailsModal,
  FilterDropdown,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

const CLASSIFICATIONS = ["Minimum", "Medium", "Maximum", "High"];
const STATUSES = ["Active", "Released", "Transferred", "Deactivated"];

export default function PrisonerManagement({ subView = "prisoners-records", globalSearch = "", refreshSignal }) {
  const [prisoners, setPrisoners] = useState([]);
  const [cells, setCells] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [restrictions, setRestrictions] = useState([]);
  const [sentences, setSentences] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const [detailPrisoner, setDetailPrisoner] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPrisoner, setEditingPrisoner] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    gender: "Male",
    dateOfBirth: "",
    admissionDate: new Date().toISOString().slice(0, 10),
    securityClassification: "Medium",
    legalStatus: "Convicted",
    prisonerCategory: "General",
    status: "Active",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, cRes, aRes, rRes, sRes] = await Promise.allSettled([
        wbcApi.prisoners.getAll(),
        wbcApi.cells.getAll(),
        wbcApi.cellAssignments.getAll(),
        wbcApi.separationRestrictions.getAll(),
        wbcApi.prisonerSentences.getAll(),
      ]);

      if (pRes.status === "rejected") throw pRes.reason;

      setPrisoners(unwrapList(pRes.value));
      setCells(cRes.status === "fulfilled" ? unwrapList(cRes.value) : []);
      setAssignments(aRes.status === "fulfilled" ? unwrapList(aRes.value) : []);
      setRestrictions(rRes.status === "fulfilled" ? unwrapList(rRes.value) : []);
      setSentences(sRes.status === "fulfilled" ? unwrapList(sRes.value) : []);
    } catch (err) {
      setError(err.message || "Failed to load prisoner records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, refreshSignal]);

  const cellById = useMemo(() => {
    const map = new Map();
    cells.forEach((c) => map.set(c.cellID ?? c.cellId, c));
    return map;
  }, [cells]);

  const enrichedPrisoners = useMemo(() => {
    return prisoners.map((p) => {
      const id = p.prisonerID ?? p.prisonerId ?? p.id;
      const fullName =
        p.fullName || [p.firstName, p.lastName].filter(Boolean).join(" ") || `Prisoner #${id}`;
      const pAssignments = assignments.filter((a) => (a.prisonerID ?? a.prisonerId) === id);
      const activeAssignment = pAssignments.find((a) => !a.releasedAt && !a.ReleasedAt);
      const activeCell = activeAssignment
        ? cellById.get(activeAssignment.cellID ?? activeAssignment.cellId)
        : null;
      const pRestrictions = restrictions.filter(
        (r) =>
          (r.isActive === true || String(r.status || "").toLowerCase() === "active") &&
          ((r.prisonerID1 ?? r.prisonerId1) === id || (r.prisonerID2 ?? r.prisonerId2) === id)
      );
      const pSentences = sentences.filter((s) => (s.prisonerID ?? s.prisonerId) === id);

      return {
        ...p,
        _id: id,
        _fullName: fullName,
        _activeAssignment: activeAssignment,
        _activeCellNumber: activeCell?.cellNumber || (activeAssignment ? `Cell #${activeAssignment.cellID}` : "Unassigned"),
        _assignmentHistory: pAssignments,
        _restrictions: pRestrictions,
        _sentences: pSentences,
      };
    });
  }, [prisoners, assignments, cellById, restrictions, sentences]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return enrichedPrisoners.filter((p) => {
      if (classFilter !== "All" && p.securityClassification !== classFilter) return false;
      if (statusFilter !== "All" && String(p.status || "").toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (effectiveSearch) {
        const hay = `${p._id} ${p._fullName} ${p.securityClassification || ""} ${p._activeCellNumber}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [enrichedPrisoners, classFilter, statusFilter, effectiveSearch]);

  const openCreate = () => {
    setEditingPrisoner(null);
    setForm({
      firstName: "",
      lastName: "",
      gender: "Male",
      dateOfBirth: "",
      admissionDate: new Date().toISOString().slice(0, 10),
      securityClassification: "Medium",
      legalStatus: "Convicted",
      prisonerCategory: "General",
      status: "Active",
    });
    setFormError("");
    setEditorOpen(true);
  };

  const openEdit = (p) => {
    setEditingPrisoner(p);
    setForm({
      firstName: p.firstName || p._fullName.split(" ")[0] || "",
      lastName: p.lastName || p._fullName.split(" ").slice(1).join(" ") || "",
      gender: p.gender || "Male",
      dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : "",
      admissionDate: p.admissionDate ? String(p.admissionDate).slice(0, 10) : "",
      securityClassification: p.securityClassification || "Medium",
      legalStatus: p.legalStatus || "Convicted",
      prisonerCategory: p.prisonerCategory || "General",
      status: p.status || "Active",
    });
    setFormError("");
    setEditorOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!form.firstName.trim() || !form.lastName.trim() || !form.admissionDate) {
      setFormError("First name, last name, and admission date are required.");
      return;
    }

    setSaving(true);
    try {
      if (editingPrisoner) {
        await wbcApi.prisoners.update(editingPrisoner._id, form);
        setNotice(`Updated prisoner record #${editingPrisoner._id}.`);
      } else {
        await wbcApi.prisoners.create(form);
        setNotice(`Created prisoner record for ${form.firstName} ${form.lastName}.`);
      }
      setEditorOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err.message || "Failed to save prisoner record.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setSaving(true);
    try {
      await wbcApi.prisoners.deactivate(deactivateTarget._id);
      setNotice(`Prisoner #${deactivateTarget._id} deactivated.`);
      setDeactivateTarget(null);
      await loadAll();
    } catch (err) {
      setError(
        err.message ||
          "Cannot deactivate prisoner. Verify the prisoner has no active cell assignment."
      );
      setDeactivateTarget(null);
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

      {/* Sentence View when navigated to Prisoner Sentences */}
      {subView === "prisoners-sentences" && (
        <div className="sa-card">
          <div className="sa-card-header">
            <div>
              <h3>Prisoner Sentences Registry</h3>
              <p className="sa-card-sub">
                Case numbers, durations, and sentencing dates from PrisonerSentencesController.
              </p>
            </div>
          </div>
          <DataTable
            loading={loading}
            error={error}
            onRetry={loadAll}
            rows={sentences}
            keyField={(s, i) => s.sentenceID ?? s.sentenceId ?? i}
            emptyTitle="No sentence records returned"
            emptyDescription="No records available from /api/PrisonerSentences."
            columns={[
              { key: "sentenceID", header: "Sentence ID", render: (s) => `#${s.sentenceID ?? s.sentenceId}` },
              { key: "prisonerID", header: "Prisoner ID", render: (s) => `#${s.prisonerID ?? s.prisonerId}` },
              { key: "caseNumber", header: "Case Number", render: (s) => <strong>{s.caseNumber || "—"}</strong> },
              { key: "offense", header: "Offense / Charge", render: (s) => s.offense || s.crimeDescription || "—" },
              {
                key: "sentenceYears",
                header: "Duration",
                render: (s) =>
                  s.sentenceYears != null
                    ? `${s.sentenceYears} yr(s) ${s.sentenceMonths || 0} mo(s)`
                    : s.duration || "—",
              },
              {
                key: "startDate",
                header: "Start Date",
                render: (s) => (s.startDate ? String(s.startDate).slice(0, 10) : "—"),
              },
            ]}
          />
        </div>
      )}

      {/* Main Prisoner Directory */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>
              {subView === "prisoners-classifications"
                ? "Prisoner Security Classifications"
                : subView === "prisoners-status"
                ? "Prisoner Custodial Status"
                : "Prisoner Directory"}
            </h3>
            <p className="sa-card-sub">
              Search prisoners, inspect profiles, active cell assignments, sentences, and separation rules.
            </p>
          </div>
          <button type="button" className="sa-btn sa-btn-primary" onClick={openCreate}>
            <Plus size={16} /> Register Prisoner
          </button>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by prisoner ID, name, or cell..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Classification"
              value={classFilter}
              onChange={setClassFilter}
              options={["All", ...CLASSIFICATIONS]}
            />
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={["All", ...STATUSES]}
            />
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={loadAll}
          rows={filtered}
          keyField="_id"
          emptyTitle="No prisoner records match your filter"
          columns={[
            { key: "_id", header: "Prisoner ID", render: (p) => <span className="sa-mono">#{p._id}</span> },
            {
              key: "_fullName",
              header: "Full Name",
              render: (p) => (
                <div>
                  <strong>{p._fullName}</strong>
                  <div className="sa-muted-xs">
                    Admitted: {p.admissionDate ? String(p.admissionDate).slice(0, 10) : "—"}
                  </div>
                </div>
              ),
            },
            {
              key: "securityClassification",
              header: "Classification",
              render: (p) => <StatusBadge status={p.securityClassification || "Medium"} />,
            },
            {
              key: "_activeCellNumber",
              header: "Current Cell",
              render: (p) => <strong>{p._activeCellNumber}</strong>,
            },
            {
              key: "_restrictions",
              header: "Separation Rules",
              render: (p) =>
                p._restrictions.length > 0 ? (
                  <span className="sa-alert-chip">
                    <ShieldAlert size={13} /> {p._restrictions.length} Active
                  </span>
                ) : (
                  <span className="sa-muted-xs">None</span>
                ),
            },
            {
              key: "status",
              header: "Status",
              render: (p) => <StatusBadge status={p.status || "Active"} />,
            },
            {
              key: "actions",
              header: "Actions",
              render: (p) => (
                <div className="sa-row-actions">
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => setDetailPrisoner(p)}
                  >
                    Profile
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-ghost"
                    onClick={() => openEdit(p)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-danger-outline"
                    disabled={!!p._activeAssignment}
                    title={
                      p._activeAssignment
                        ? "Release active cell assignment before deactivating prisoner"
                        : "Deactivate prisoner"
                    }
                    onClick={() => setDeactivateTarget(p)}
                  >
                    Deactivate
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* Comprehensive Prisoner Profile Modal */}
      <DetailsModal
        open={!!detailPrisoner}
        wide
        title={detailPrisoner?._fullName || "Prisoner Profile"}
        subtitle={`Prisoner ID #${detailPrisoner?._id} · ${detailPrisoner?.securityClassification || ""}`}
        onClose={() => setDetailPrisoner(null)}
        footer={
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => setDetailPrisoner(null)}
          >
            Close Profile
          </button>
        }
      >
        {detailPrisoner && (
          <div className="sa-stack">
            <div className="sa-detail-grid">
              <div>
                <span>Prisoner ID</span>
                <strong>#{detailPrisoner._id}</strong>
              </div>
              <div>
                <span>Security Classification</span>
                <StatusBadge status={detailPrisoner.securityClassification || "—"} />
              </div>
              <div>
                <span>Custodial Status</span>
                <StatusBadge status={detailPrisoner.status || "—"} />
              </div>
              <div>
                <span>Current Assigned Cell</span>
                <strong>{detailPrisoner._activeCellNumber}</strong>
              </div>
              <div>
                <span>Gender</span>
                <strong>{detailPrisoner.gender || "—"}</strong>
              </div>
              <div>
                <span>Date of Birth</span>
                <strong>
                  {detailPrisoner.dateOfBirth ? String(detailPrisoner.dateOfBirth).slice(0, 10) : "—"}
                </strong>
              </div>
              <div>
                <span>Admission Date</span>
                <strong>
                  {detailPrisoner.admissionDate ? String(detailPrisoner.admissionDate).slice(0, 10) : "—"}
                </strong>
              </div>
              <div>
                <span>Legal Status</span>
                <strong>{detailPrisoner.legalStatus || "—"}</strong>
              </div>
            </div>

            <div>
              <h4>Active Separation Restrictions ({detailPrisoner._restrictions.length})</h4>
              {detailPrisoner._restrictions.length === 0 ? (
                <p className="sa-muted-xs">No active separation restrictions on record.</p>
              ) : (
                <ul className="sa-simple-list">
                  {detailPrisoner._restrictions.map((r, i) => (
                    <li key={r.restrictionID ?? i}>
                      <strong>Restriction #{r.restrictionID}</strong>: Pair ({r.prisonerID1} ↔{" "}
                      {r.prisonerID2}) — {r.reason || "Separation required"}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4>Sentence Records ({detailPrisoner._sentences.length})</h4>
              {detailPrisoner._sentences.length === 0 ? (
                <p className="sa-muted-xs">No sentence records linked to this prisoner.</p>
              ) : (
                <ul className="sa-simple-list">
                  {detailPrisoner._sentences.map((s, i) => (
                    <li key={s.sentenceID ?? i}>
                      <strong>Case {s.caseNumber}</strong> — {s.offense || "Recorded offense"} (Start:{" "}
                      {s.startDate ? String(s.startDate).slice(0, 10) : "—"})
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4>Cell Assignment History ({detailPrisoner._assignmentHistory.length})</h4>
              {detailPrisoner._assignmentHistory.length === 0 ? (
                <p className="sa-muted-xs">No historical cell assignments found.</p>
              ) : (
                <ul className="sa-simple-list">
                  {detailPrisoner._assignmentHistory.map((a, i) => {
                    const c = cellById.get(a.cellID ?? a.cellId);
                    return (
                      <li key={a.assignmentID ?? i}>
                        <strong>{c?.cellNumber || `Cell #${a.cellID}`}</strong> · Assigned:{" "}
                        {a.assignedAt ? new Date(a.assignedAt).toLocaleString() : "—"} ·{" "}
                        {a.releasedAt
                          ? `Released: ${new Date(a.releasedAt).toLocaleString()}`
                          : "Currently Active"}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </DetailsModal>

      {/* Create / Edit Prisoner Modal */}
      <DetailsModal
        open={editorOpen}
        title={editingPrisoner ? `Edit Prisoner #${editingPrisoner._id}` : "Register New Prisoner"}
        subtitle="Validated by PrisonersController before persisting to MariaDB."
        onClose={() => setEditorOpen(false)}
      >
        <form onSubmit={handleSave} className="sa-form">
          <div className="sa-form-row">
            <label className="sa-field">
              <span>First Name *</span>
              <input
                type="text"
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </label>
            <label className="sa-field">
              <span>Last Name *</span>
              <input
                type="text"
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </label>
          </div>
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Gender</span>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </label>
            <label className="sa-field">
              <span>Date of Birth</span>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              />
            </label>
          </div>
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Admission Date *</span>
              <input
                type="date"
                required
                value={form.admissionDate}
                onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
              />
            </label>
            <label className="sa-field">
              <span>Security Classification *</span>
              <select
                value={form.securityClassification}
                onChange={(e) => setForm({ ...form, securityClassification: e.target.value })}
              >
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="sa-form-row">
            <label className="sa-field">
              <span>Legal Status</span>
              <input
                type="text"
                value={form.legalStatus}
                onChange={(e) => setForm({ ...form, legalStatus: e.target.value })}
              />
            </label>
            <label className="sa-field">
              <span>Custodial Status</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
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
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingPrisoner ? "Update Record" : "Create Prisoner"}
            </button>
          </div>
        </form>
      </DetailsModal>

      <ConfirmationModal
        open={!!deactivateTarget}
        title="Deactivate Prisoner Record?"
        message={`Confirm deactivation for ${deactivateTarget?._fullName} (#${deactivateTarget?._id}). Backend rules block deactivation if an active cell assignment exists.`}
        confirmLabel="Deactivate Prisoner"
        busy={saving}
        onConfirm={handleDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}