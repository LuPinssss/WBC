import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  AlertTriangle,
  ArrowRightLeft,
  Plus,
} from "lucide-react";
import {
  usePrisoners,
  isClassificationCompatible,
} from "../../data/PrisonerContext";

export default function RestrictionForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const {
    prisoners,
    cells,
    restrictions,
    addRestriction,
    updateRestriction,
    movePrisonerToCell,
    currentOfficer,
  } = usePrisoners();

  const existing = isEdit ? restrictions.find((r) => r.id === id) : null;

  const [form, setForm] = useState(() => {
    if (!existing) {
      return {
        prisonerA: "",
        prisonerB: "",
        level: "Mandatory",
        status: "Active",
        reason: "",
      };
    }
    return {
      prisonerA: existing.prisonerA,
      prisonerB: existing.prisonerB,
      level: existing.level,
      status: existing.status,
      reason: existing.reason,
    };
  });

  const [error, setError] = useState("");
  const [conflictModal, setConflictModal] = useState(null); // { cellId, cellName, prisonerAId, prisonerBId }
  const [selectedMoverId, setSelectedMoverId] = useState("");
  const [targetCellId, setTargetCellId] = useState("");

  if (isEdit && !existing) {
    return (
      <div className="e-page">
        <p className="e-empty">Restriction "{id}" was not found.</p>
        <Link to="/employee/restrictions" className="e-back-link">
          <ArrowLeft size={16} /> Back to Separation Restrictions
        </Link>
      </div>
    );
  }

  const activePrisoners = prisoners.filter((p) => p.status !== "Released");
  const today = new Date().toISOString().slice(0, 10);

  function checkAndPromptSameCell(pAId, pBId) {
    const sharedCell = cells.find(
      (c) => c.occupants.includes(pAId) && c.occupants.includes(pBId)
    );
    if (!sharedCell) {
      navigate("/employee/restrictions");
      return;
    }
    setSelectedMoverId(pBId);
    setTargetCellId("");
    setConflictModal({
      cellId: sharedCell.id,
      cellName: sharedCell.name,
      prisonerAId: pAId,
      prisonerBId: pBId,
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!form.prisonerA || !form.prisonerB) {
      setError("Select both prisoners for the separation pair.");
      return;
    }
    if (form.prisonerA === form.prisonerB) {
      setError("Prisoner A and Prisoner B must be two different inmates.");
      return;
    }
    if (!form.reason.trim()) {
      setError("Enter a clear reason for this separation restriction.");
      return;
    }

    if (isEdit) {
      updateRestriction(existing.id, {
        level: form.level,
        status: form.status,
        reason: form.reason.trim(),
      });
      if (form.status === "Active") {
        checkAndPromptSameCell(existing.prisonerA, existing.prisonerB);
      } else {
        navigate("/employee/restrictions");
      }
      return;
    }

    const res = addRestriction(form);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    checkAndPromptSameCell(form.prisonerA, form.prisonerB);
  }

  const moverPrisoner = prisoners.find((p) => p.id === selectedMoverId);
  const eligibleCells =
    conflictModal && moverPrisoner
      ? cells.filter(
          (c) =>
            c.id !== conflictModal.cellId &&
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

  function handleRelocateNow() {
    if (!moverPrisoner || !targetCellId) return;
    const res = movePrisonerToCell(
      moverPrisoner.id,
      targetCellId,
      `Separated from ${
        selectedMoverId === conflictModal.prisonerAId
          ? conflictModal.prisonerBId
          : conflictModal.prisonerAId
      } via Separation Restrictions`
    );
    if (res.ok) {
      navigate("/employee/restrictions");
    }
  }

  return (
    <div className="e-page">
      <Link to="/employee/restrictions" className="e-back-link">
        <ArrowLeft size={16} /> Back to Separation Restrictions
      </Link>

      <div className="e-head-row">
        <div>
          <h1>
            {isEdit
              ? `Edit Separation Restriction (${existing.id})`
              : "Log Separation Restriction"}
          </h1>
          <p>
            Establish a two-way same-cell separation rule. Enforced immediately across cell assignments.
          </p>
        </div>
      </div>

      {error && (
        <div className="e-alert-box is-danger" role="alert">
          {error}
        </div>
      )}

      <form className="e-form-stack" onSubmit={handleSubmit} noValidate>
        <section className="e-card">
          <h2>1. Restricted Inmate Pair</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="prisonerA">
                Prisoner A <span className="e-req">*</span>
              </label>
              <select
                id="prisonerA"
                className="e-select"
                disabled={isEdit}
                value={form.prisonerA}
                onChange={(e) => {
                  setForm({ ...form, prisonerA: e.target.value });
                  setError("");
                }}
              >
                <option value="">Select first prisoner...</option>
                {activePrisoners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.firstName} {p.lastName} ({p.classification})
                    {p.currentCell ? ` • Cell ${p.currentCell}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="e-field">
              <label htmlFor="prisonerB">
                Prisoner B <span className="e-req">*</span>
              </label>
              <select
                id="prisonerB"
                className="e-select"
                disabled={isEdit}
                value={form.prisonerB}
                onChange={(e) => {
                  setForm({ ...form, prisonerB: e.target.value });
                  setError("");
                }}
              >
                <option value="">Select second prisoner...</option>
                {activePrisoners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.firstName} {p.lastName} ({p.classification})
                    {p.currentCell ? ` • Cell ${p.currentCell}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="e-card">
          <h2>2. Enforcement & Audit Details</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="ruleLevel">
                Enforcement Type <span className="e-req">*</span>
              </label>
              <select
                id="ruleLevel"
                className="e-select"
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value })}
              >
                <option value="Mandatory">
                  Mandatory (Blocks same-cell assignment)
                </option>
                <option value="Advisory">
                  Advisory (Shows warning during assignment)
                </option>
              </select>
            </div>

            {isEdit ? (
              <div className="e-field">
                <label htmlFor="ruleStatus">Status</label>
                <select
                  id="ruleStatus"
                  className="e-select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            ) : (
              <div className="e-field">
                <label>Recorded By / Date</label>
                <input
                  className="e-input"
                  readOnly
                  value={`${currentOfficer} • ${today}`}
                />
              </div>
            )}

            <div className="e-field is-full">
              <label htmlFor="ruleReason">
                Reason for Separation <span className="e-req">*</span>
              </label>
              <textarea
                id="ruleReason"
                rows={3}
                className="e-textarea"
                placeholder="Document gang affiliation, co-defendant conflict, or safety incident..."
                value={form.reason}
                onChange={(e) => {
                  setForm({ ...form, reason: e.target.value });
                  setError("");
                }}
              />
            </div>
          </div>
        </section>

        <div className="e-head-actions">
          <button type="submit" className="e-btn e-btn-primary">
            <Save size={17} />
            {isEdit ? "Save Changes" : "Save Separation Restriction"}
          </button>
          <Link to="/employee/restrictions" className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>

      {/* Same-Cell Conflict Resolution Popup */}
      {conflictModal && (
        <div className="e-modal-backdrop">
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Same-Cell Separation Conflict"
          >
            <div className="e-modal-head">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <AlertTriangle size={20} color="#C62828" />
                  Same-Cell Conflict Detected
                </h2>
                <p className="e-soft" style={{ margin: "4px 0 0" }}>
                  Both <strong>{conflictModal.prisonerAId}</strong> and{" "}
                  <strong>{conflictModal.prisonerBId}</strong> are currently housed in{" "}
                  <strong>
                    {conflictModal.cellId} ({conflictModal.cellName})
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="e-field" style={{ marginBottom: "14px" }}>
              <label htmlFor="moverSelect">
                Select Prisoner to Move Out of {conflictModal.cellId}
              </label>
              <select
                id="moverSelect"
                className="e-select"
                value={selectedMoverId}
                onChange={(e) => {
                  setSelectedMoverId(e.target.value);
                  setTargetCellId("");
                }}
              >
                {[conflictModal.prisonerAId, conflictModal.prisonerBId].map(
                  (pid) => {
                    const p = prisoners.find((item) => item.id === pid);
                    return (
                      <option key={pid} value={pid}>
                        {pid} — {p ? `${p.firstName} ${p.lastName}` : pid} (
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
                  <label htmlFor="destCellSelect">
                    Select Compatible Destination Cell ({moverPrisoner?.classification} Security)
                  </label>
                  <select
                    id="destCellSelect"
                    className="e-select"
                    value={targetCellId}
                    onChange={(e) => setTargetCellId(e.target.value)}
                  >
                    <option value="">Choose an available compatible cell...</option>
                    {eligibleCells.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} — {c.name} ({c.classification} •{" "}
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
                    onClick={handleRelocateNow}
                  >
                    <ArrowRightLeft size={16} />
                    Move Prisoner to Selected Cell
                  </button>
                  <button
                    type="button"
                    className="e-btn e-btn-outline"
                    onClick={() => navigate("/employee/restrictions")}
                  >
                    Resolve Later
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="e-alert-box is-danger">
                  <strong>No Compatible Available Cell Found:</strong> There are currently no open cells matching{" "}
                  <strong>{moverPrisoner?.classification} Security</strong> for{" "}
                  <strong>
                    {moverPrisoner?.firstName} {moverPrisoner?.lastName}
                  </strong>
                  . Create a new compatible cell in Cell Management so they can be separated safely.
                </div>

                <div className="e-head-actions">
                  <Link
                    to="/employee/cells/new"
                    className="e-btn e-btn-primary"
                  >
                    <Plus size={16} />
                    Go to Add New Cell
                  </Link>
                  <button
                    type="button"
                    className="e-btn e-btn-outline"
                    onClick={() => navigate("/employee/restrictions")}
                  >
                    Keep Conflict Flagged & Return
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}