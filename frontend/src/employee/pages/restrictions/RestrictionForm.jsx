import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  AlertTriangle,
  ArrowRightLeft,
  Plus,
  Search,
} from "lucide-react";
import {
  usePrisoners,
  isClassificationCompatible,
} from "../../data/PrisonerContext";

function PrisonerSearchPicker({
  id,
  label,
  prisoners,
  selectedId,
  disabledId,
  onSelect,
}) {
  const [query, setQuery] = useState(() => {
    const found = prisoners.find((p) => String(p.id) === String(selectedId));
    return found
      ? `${found.displayId || found.id} — ${found.firstName} ${found.lastName} (${found.classification})`
      : "";
  });
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!selectedId) {
      setQuery("");
      return;
    }
    const found = prisoners.find((p) => String(p.id) === String(selectedId));
    if (found) {
      setQuery(
        `${found.displayId || found.id} — ${found.firstName} ${found.lastName} (${found.classification})`
      );
    }
  }, [selectedId, prisoners]);

  useEffect(() => {
    function onDocDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return prisoners.filter((p) => {
      if (String(p.id) === String(disabledId)) return false;
      if (!q) return true;
      return `${p.displayId || p.id} ${p.firstName} ${p.lastName} ${p.classification} ${
        p.currentCell || "unassigned"
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [prisoners, query, disabledId]);

  return (
    <div className="e-field" ref={wrapRef}>
      <label htmlFor={id}>
        {label} <span className="e-req">*</span>
      </label>
      <div className="e-combo-wrap">
        <div className="e-search-box" style={{ maxWidth: "100%" }}>
          <Search size={16} aria-hidden="true" />
          <input
            id={id}
            type="text"
            autoComplete="off"
            className="e-input"
            placeholder="Search by prisoner name, ID, security level, or cell..."
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              if (selectedId) onSelect("");
            }}
          />
        </div>

        {open && (
          <div className="e-combo-menu" role="listbox" aria-label={label}>
            {matches.length === 0 ? (
              <div className="e-combo-empty">
                No matching inmates found for "{query}".
              </div>
            ) : (
              matches.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`e-combo-item ${
                    String(selectedId) === String(p.id) ? "is-selected" : ""
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelect(p.id);
                    setQuery(
                      `${p.displayId || p.id} — ${p.firstName} ${p.lastName} (${p.classification})`
                    );
                    setOpen(false);
                  }}
                >
                  <span>
                    <strong>{p.displayId || p.id}</strong> — {p.firstName} {p.lastName}
                  </span>
                  <span className="e-soft">
                    {p.classification}
                    {p.currentCell ? ` • Cell #${p.currentCell}` : " • Unassigned"}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function RestrictionForm() {
  const navigate = useNavigate();
  const {
    prisoners,
    cells,
    restrictions,
    addRestriction,
    movePrisonerToCell,
    currentOfficer,
  } = usePrisoners();

  const [form, setForm] = useState({
    prisonerA: "",
    prisonerB: "",
    level: "Mandatory",
    reason: "",
  });

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [conflictModal, setConflictModal] = useState(null);
  const [selectedMoverId, setSelectedMoverId] = useState("");
  const [targetCellId, setTargetCellId] = useState("");

  const activePrisoners = prisoners.filter(
    (p) => p.status !== "Inactive" && p.status !== "Released"
  );
  const today = new Date().toISOString().slice(0, 10);

  function openConflictModal(sharedCell, pAId, pBId) {
    if (!sharedCell) {
      navigate("/employee/restrictions");
      return;
    }
    setSelectedMoverId(pBId);
    setTargetCellId("");
    setConflictModal({
      cellId: sharedCell.id,
      cellDisplay: sharedCell.displayId || sharedCell.id,
      cellName: sharedCell.name,
      prisonerAId: pAId,
      prisonerBId: pBId,
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    if (!form.prisonerA || !form.prisonerB) {
      setError("Search and select both prisoners for the separation pair.");
      return;
    }
    if (String(form.prisonerA) === String(form.prisonerB)) {
      setError("Prisoner A and Prisoner B must be two different inmates.");
      return;
    }
    if (!form.reason.trim()) {
      setError("Enter a clear reason for this separation restriction.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await addRestriction({ ...form, level: "Mandatory" });
      if (!res?.ok) {
        setError(res?.error || "Failed to save restriction.");
        return;
      }

      const sharedCell = cells.find(
        (c) =>
          c.occupants.includes(Number(form.prisonerA)) &&
          c.occupants.includes(Number(form.prisonerB))
      );
      openConflictModal(sharedCell, Number(form.prisonerA), Number(form.prisonerB));
    } finally {
      setSubmitting(false);
    }
  }

  const moverPrisoner = prisoners.find((p) => String(p.id) === String(selectedMoverId));
  const eligibleCells =
    conflictModal && moverPrisoner
      ? cells.filter(
          (c) =>
            !c.isTempHolding &&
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

  async function handleRelocateNow() {
    if (!moverPrisoner || !targetCellId) return;
    const res = await movePrisonerToCell(
      moverPrisoner.id,
      targetCellId,
      "Separated via Separation Restrictions"
    );
    if (res?.ok) {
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
          <h1>Log Separation Restriction</h1>
          <p>
            Establish a two-way same-cell separation rule. Enforced immediately
            across cell assignments.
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
            <PrisonerSearchPicker
              id="prisonerASearch"
              label="Prisoner A"
              prisoners={activePrisoners}
              selectedId={form.prisonerA}
              disabledId={form.prisonerB}
              onSelect={(pid) => {
                setForm((prev) => ({ ...prev, prisonerA: pid }));
                setError("");
              }}
            />

            <PrisonerSearchPicker
              id="prisonerBSearch"
              label="Prisoner B"
              prisoners={activePrisoners}
              selectedId={form.prisonerB}
              disabledId={form.prisonerA}
              onSelect={(pid) => {
                setForm((prev) => ({ ...prev, prisonerB: pid }));
                setError("");
              }}
            />
          </div>
        </section>

        <section className="e-card">
          <h2>2. Enforcement & Audit Details</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="ruleLevel">Enforcement Type</label>
              <input
                id="ruleLevel"
                className="e-input"
                readOnly
                value="Mandatory (Blocks same-cell assignment)"
              />
            </div>

            <div className="e-field">
              <label>Recorded By / Date</label>
              <input
                className="e-input"
                readOnly
                value={`${currentOfficer} • ${today}`}
              />
            </div>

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
          <button
            type="submit"
            className="e-btn e-btn-primary"
            disabled={submitting}
          >
            <Save size={17} />
            {submitting ? "Saving..." : "Save Separation Restriction"}
          </button>
          <Link to="/employee/restrictions" className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>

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
                  <strong>{conflictModal.prisonerBId}</strong> are currently
                  housed in{" "}
                  <strong>
                    {conflictModal.cellDisplay} ({conflictModal.cellName})
                  </strong>
                  .
                </p>
              </div>
            </div>

            <div className="e-field" style={{ marginBottom: "14px" }}>
              <label htmlFor="moverSelect">
                Select Prisoner to Move Out of {conflictModal.cellDisplay}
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
                  <label htmlFor="destCellSelect">
                    Select Compatible Destination Cell (
                    {moverPrisoner?.classification} Security)
                  </label>
                  <select
                    id="destCellSelect"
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
                  <strong>No Compatible Available Cell Found:</strong> There are
                  currently no open cells matching{" "}
                  <strong>{moverPrisoner?.classification} Security</strong> for{" "}
                  <strong>
                    {moverPrisoner?.firstName} {moverPrisoner?.lastName}
                  </strong>
                  .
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