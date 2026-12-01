import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  PlusCircle,
  AlertTriangle,
  ArrowRightLeft,
  Trash2,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { FormSkeleton } from "../../components/Skeleton";

const BACKEND_CELL_LEVELS = ["Medium", "High"];
const STARTER_BUILDING = "Main Building";

function normalizeCellLevel(level) {
  const val = String(level || "").trim().toLowerCase();
  if (val === "high" || val === "maximum") return "High";
  return "Medium";
}

function buildFormState(existing, today) {
  if (!existing) {
    return {
      name: "",
      building: STARTER_BUILDING,
      block: "",
      classification: "Medium",
      gender: "Male",
      isSingleCell: false,
      capacity: "4",
      status: "Available",
      maintenanceStart: today,
      maintenanceEnd: "",
    };
  }

  return {
    name: existing.name || existing.cellNumber || "",
    building: String(existing.building || "").trim() || STARTER_BUILDING,
    block: String(existing.block || "").trim(),
    classification: normalizeCellLevel(
      existing.securityLevel ?? existing.classification
    ),
    gender: existing.gender === "Female" ? "Female" : "Male",
    isSingleCell: Boolean(existing.isSingleCell) || Number(existing.capacity) === 1,
    capacity: String(existing.capacity ?? 1),
    status: existing.status || "Available",
    maintenanceStart: existing.maintenanceStart || today,
    maintenanceEnd: existing.maintenanceEnd || "",
  };
}

export default function CellForm() {
  const { id } = useParams();
  const numericId = Number(id);
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const {
    cells,
    buildings,
    loading,
    error,
    addBuilding,
    addBlockToBuilding,
    addCell,
    updateCell,
    deactivateCell,
    transferAllForMaintenance,
  } = usePrisoners();

  const existing = isEdit
    ? cells.find(
        (c) =>
          (Number.isFinite(numericId) && numericId > 0 && Number(c.id) === numericId) ||
          String(c.id) === String(id) ||
          String(c.cellID) === String(id)
      )
    : null;

  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState(() => buildFormState(existing, today));
  const [errors, setErrors] = useState({});
  const [bannerError, setBannerError] = useState("");
  const [showMaintTransferPrompt, setShowMaintTransferPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [newBuildingName, setNewBuildingName] = useState("");
  const [newBlockName, setNewBlockName] = useState("");
  const [structureMsg, setStructureMsg] = useState("");

  useEffect(() => {
    if (existing) {
      setForm(buildFormState(existing, today));
      setErrors({});
      setBannerError("");
    }
  }, [existing, today]);

  if (loading && isEdit && !existing) {
    return <FormSkeleton />;
  }

  if (error && isEdit && !existing) {
    return (
      <div className="e-page">
        <Link to="/employee/cells" className="e-back-link">
          <ArrowLeft size={16} /> Back to Cell List
        </Link>
        <div className="e-alert-box is-danger">{error}</div>
      </div>
    );
  }

  if (isEdit && !existing) {
    return (
      <div className="e-page">
        <p className="e-empty">Cell record "{id}" was not found.</p>
        <Link to="/employee/cells" className="e-back-link">
          <ArrowLeft size={16} /> Back to Cell List
        </Link>
      </div>
    );
  }

  const buildingOptions = Array.from(
    new Set([
      STARTER_BUILDING,
      ...buildings.map((b) => b.name).filter(Boolean),
    ])
  );

  const activeBuilding = form.building || STARTER_BUILDING;
  const selectedBuildingObj = buildings.find((b) => b.name === activeBuilding);
  const availableBlocks = Array.from(
    new Set([
      ...(selectedBuildingObj?.blocks || []),
      ...cells
        .filter((c) => (c.building || STARTER_BUILDING) === activeBuilding && c.block)
        .map((c) => c.block),
    ])
  );

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    setBannerError("");
  }

  function handleCreateBuilding() {
    const res = addBuilding(newBuildingName);
    if (!res.ok) {
      setStructureMsg(res.error);
      return;
    }
    const created = newBuildingName.trim();
    setForm((prev) => ({ ...prev, building: created, block: "" }));
    setNewBuildingName("");
    setStructureMsg(`Building "${created}" added and selected.`);
  }

  function handleCreateBlock() {
    const res = addBlockToBuilding(activeBuilding, newBlockName);
    if (!res.ok) {
      setStructureMsg(res.error);
      return;
    }
    const created = newBlockName.trim();
    setForm((prev) => ({ ...prev, building: activeBuilding, block: created }));
    setNewBlockName("");
    setStructureMsg(`Block "${created}" added to ${activeBuilding}.`);
  }

  function validate() {
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = "Cell number / name is required.";

    const cap = form.isSingleCell ? 1 : Number(form.capacity);
    if (
      !form.isSingleCell &&
      (form.capacity === "" || Number.isNaN(cap) || cap < 1 || cap > 20)
    ) {
      nextErrors.capacity = "Enter a valid capacity between 1 and 20.";
    }

    const occupantCount = existing?.occupants?.length ?? 0;
    if (isEdit && cap < occupantCount) {
      nextErrors.capacity = `Cannot lower capacity (${cap}) below current occupants (${occupantCount}). Transfer prisoners first.`;
    }

    if (form.status === "Maintenance") {
      if (!form.maintenanceStart) {
        nextErrors.maintenanceStart = "Select a maintenance start date.";
      } else if (!isEdit && form.maintenanceStart < today) {
        nextErrors.maintenanceStart = "Start date cannot be earlier than today.";
      }
      if (!form.maintenanceEnd) {
        nextErrors.maintenanceEnd = "Select a maintenance end date.";
      } else if (form.maintenanceEnd < (form.maintenanceStart || today)) {
        nextErrors.maintenanceEnd = "End date cannot be earlier than the start date.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validate() || submitting) return;

    setSubmitting(true);
    const chosenLevel = normalizeCellLevel(form.classification);

    const payload = {
      name: form.name.trim(),
      cellNumber: form.name.trim(),
      building: activeBuilding,
      block: form.block,
      securityLevel: chosenLevel,
      classification: chosenLevel,
      gender: form.gender,
      cellType: existing?.cellType || form.gender,
      isSingleCell: form.isSingleCell,
      capacity: form.isSingleCell ? 1 : Number(form.capacity),
      status: form.status,
      maintenanceStart: form.status === "Maintenance" ? form.maintenanceStart : "",
      maintenanceEnd: form.status === "Maintenance" ? form.maintenanceEnd : "",
    };

    try {
      if (!isEdit) {
        const created = await addCell(payload);
        if (!created?.ok) {
          setBannerError(created?.error || "Failed to create cell.");
          return;
        }
        const nextId = created.id ?? created.data?.cellID ?? created.data?.CellID;
        navigate(nextId ? `/employee/cells/${nextId}` : "/employee/cells");
        return;
      }

      const res = await updateCell(existing.id, payload);
      if (!res?.ok) {
        setBannerError(res?.error || "Failed to update cell.");
        if (res?.needsMaintenanceTransfer) {
          setShowMaintTransferPrompt(true);
        }
        return;
      }
      navigate(`/employee/cells/${existing.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemoveCell() {
    if (!existing || submitting) return;
    setBannerError("");

    const occCount = existing?.occupants?.length ?? 0;
    if (occCount > 0) {
      setBannerError(
        `Warning: Cell ${existing.name || existing.id} still has ${occCount} assigned prisoner(s). Transfer or release all prisoners from this cell before removing it.`
      );
      return;
    }

    const ok = window.confirm(
      `Remove cell "${existing.name || existing.id}"? This will mark the cell as Inactive.`
    );
    if (!ok) return;

    setSubmitting(true);
    try {
      const res = await deactivateCell(existing.id);
      if (!res?.ok) {
        setBannerError(res?.error || "Unable to remove cell.");
        return;
      }
      navigate("/employee/cells");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmMaintenanceTransfer() {
    const occCount = existing?.occupants?.length ?? 0;
    if (!validate() || !existing || submitting) return;
    const confirmed = window.confirm(
      `Finalize temporary transfer of all ${occCount} prisoner(s) out of ${existing.name || existing.id} and activate Maintenance mode?`
    );
    if (!confirmed) return;

    setSubmitting(true);
    try {
      const res = await transferAllForMaintenance(existing.id);
      if (!res?.ok) {
        setBannerError(res?.error || "Failed to transfer prisoners for maintenance.");
        return;
      }
      const chosenLevel = normalizeCellLevel(form.classification);
      const updated = await updateCell(existing.id, {
        name: form.name.trim(),
        cellNumber: form.name.trim(),
        building: activeBuilding,
        block: form.block,
        securityLevel: chosenLevel,
        classification: chosenLevel,
        gender: form.gender,
        cellType: existing?.cellType || form.gender,
        isSingleCell: form.isSingleCell,
        capacity: form.isSingleCell ? 1 : Number(form.capacity),
        status: "Maintenance",
        maintenanceStart: form.maintenanceStart,
        maintenanceEnd: form.maintenanceEnd,
      });
      if (!updated?.ok) {
        setBannerError(updated?.error || "Failed to update cell to Maintenance.");
        return;
      }
      navigate(`/employee/cells/${existing.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  const occupantCount = existing?.occupants?.length ?? 0;

  return (
    <div className="e-page">
      <Link to="/employee/cells" className="e-back-link">
        <ArrowLeft size={16} /> Back to Cell List
      </Link>

      <div className="e-head-row">
        <div>
          <h1>
            {isEdit
              ? `Edit Cell (${existing.displayId || existing.id})`
              : "Create New Cell"}
          </h1>
          <p>
            Configure cell capacity, security classification, and facility building/block placement.
          </p>
        </div>
      </div>

      {bannerError && (
        <div className="e-alert-box is-danger" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
            <AlertTriangle size={18} />
            Action Warning / Blocked
          </div>
          <p style={{ margin: "6px 0 0" }}>{bannerError}</p>

          {showMaintTransferPrompt && isEdit && occupantCount > 0 && (
            <div style={{ marginTop: "12px" }}>
              <button
                type="button"
                className="e-btn e-btn-primary"
                disabled={submitting}
                onClick={handleConfirmMaintenanceTransfer}
              >
                <ArrowRightLeft size={16} />
                Transfer All Prisoners & Activate Maintenance
              </button>
            </div>
          )}
        </div>
      )}

      <form className="e-form-stack" onSubmit={handleSubmit} noValidate>
        <section className="e-card">
          <h2>1. Facility Building & Block</h2>

          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="buildingSelect">Building</label>
              <select
                id="buildingSelect"
                className="e-select"
                value={activeBuilding}
                onChange={(e) => {
                  setField("building", e.target.value);
                  setField("block", "");
                }}
              >
                {buildingOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="e-field">
              <label htmlFor="blockSelect">Block</label>
              <select
                id="blockSelect"
                className="e-select"
                value={form.block}
                onChange={(e) => setField("block", e.target.value)}
              >
                {availableBlocks.map((bl) => (
                  <option key={bl} value={bl}>
                    {bl}
                  </option>
                ))}
              </select>
            </div>

            <div className="e-field">
              <label htmlFor="newBuildingInput">Add New Building</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  id="newBuildingInput"
                  className="e-input"
                  placeholder="e.g. North Wing Building"
                  value={newBuildingName}
                  onChange={(e) => setNewBuildingName(e.target.value)}
                />
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  onClick={handleCreateBuilding}
                >
                  <PlusCircle size={16} /> Add
                </button>
              </div>
            </div>

            <div className="e-field">
              <label htmlFor="newBlockInput">Add Block to Selected Building</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  id="newBlockInput"
                  className="e-input"
                  placeholder={`Add block inside ${activeBuilding}`}
                  value={newBlockName}
                  onChange={(e) => setNewBlockName(e.target.value)}
                />
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  onClick={handleCreateBlock}
                >
                  <PlusCircle size={16} /> Add
                </button>
              </div>
            </div>
          </div>

          {structureMsg && (
            <p
              style={{
                marginTop: "10px",
                fontSize: "13px",
                color: "var(--e-indigo)",
                fontWeight: 500,
              }}
            >
              {structureMsg}
            </p>
          )}
        </section>

        <section className="e-card">
          <h2>2. Cell Specifications & Capacity</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="cellName">
                Cell Number / Name <span className="e-req">*</span>
              </label>
              <input
                id="cellName"
                className={`e-input ${errors.name ? "has-err" : ""}`}
                placeholder="e.g. A-101 or Cell 101"
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
              />
              {errors.name && <span className="e-field-err">{errors.name}</span>}
            </div>

            <div className="e-field">
              <label htmlFor="cellClass">
                Security Classification <span className="e-req">*</span>
              </label>
              <select
                id="cellClass"
                className="e-select"
                value={form.classification}
                onChange={(e) => setField("classification", e.target.value)}
              >
                {BACKEND_CELL_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl} Security
                  </option>
                ))}
              </select>
            </div>

            <div className="e-field">
              <label htmlFor="cellGender">
                Designated Prisoner Gender <span className="e-req">*</span>
              </label>
              <select
                id="cellGender"
                className="e-select"
                value={form.gender}
                disabled={isEdit && occupantCount > 0 && Boolean(existing?.gender)}
                onChange={(e) => setField("gender", e.target.value)}
              >
                <option value="Male">Male</option>
                <option value="Female">Female (For Female)</option>
              </select>
              {isEdit && occupantCount > 0 && Boolean(existing?.gender) && (
                <span className="e-soft" style={{ fontSize: "11px" }}>
                  Gender designation cannot be changed while prisoners are assigned.
                </span>
              )}
            </div>

            <div className="e-field is-full">
              <label className="e-check-row">
                <input
                  type="checkbox"
                  checked={form.isSingleCell}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((prev) => ({
                      ...prev,
                      isSingleCell: checked,
                      capacity: checked
                        ? "1"
                        : prev.capacity === "1"
                        ? "2"
                        : prev.capacity,
                    }));
                    setErrors((prev) => ({ ...prev, capacity: "" }));
                  }}
                />
                Single Cell (automatically sets max capacity to 1 inmate)
              </label>
            </div>

            {!form.isSingleCell && (
              <div className="e-field">
                <label htmlFor="cellCapacity">
                  Max Capacity (1 – 20) <span className="e-req">*</span>
                </label>
                <input
                  id="cellCapacity"
                  type="number"
                  min="1"
                  max="20"
                  className={`e-input ${errors.capacity ? "has-err" : ""}`}
                  value={form.capacity}
                  onChange={(e) => setField("capacity", e.target.value)}
                />
                {errors.capacity && (
                  <span className="e-field-err">{errors.capacity}</span>
                )}
              </div>
            )}

            <div className="e-field">
              <label htmlFor="cellStatus">
                Operational Status <span className="e-req">*</span>
              </label>
              <select
                id="cellStatus"
                className="e-select"
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
              >
                <option value="Available">Available</option>
                <option value="Maintenance">Under Maintenance</option>
              </select>
            </div>

            {form.status === "Maintenance" && (
              <>
                <div className="e-field">
                  <label htmlFor="maintStart">
                    Maintenance Start Date <span className="e-req">*</span>
                  </label>
                  <input
                    id="maintStart"
                    type="date"
                    min={isEdit ? undefined : today}
                    className={`e-input ${errors.maintenanceStart ? "has-err" : ""}`}
                    value={form.maintenanceStart}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        maintenanceStart: nextStart,
                        maintenanceEnd:
                          prev.maintenanceEnd && prev.maintenanceEnd < nextStart
                            ? nextStart
                            : prev.maintenanceEnd,
                      }));
                      setErrors((prev) => ({ ...prev, maintenanceStart: "" }));
                    }}
                  />
                  {errors.maintenanceStart && (
                    <span className="e-field-err">{errors.maintenanceStart}</span>
                  )}
                </div>

                <div className="e-field">
                  <label htmlFor="maintEnd">
                    Maintenance End Date <span className="e-req">*</span>
                  </label>
                  <input
                    id="maintEnd"
                    type="date"
                    min={form.maintenanceStart || today}
                    className={`e-input ${errors.maintenanceEnd ? "has-err" : ""}`}
                    value={form.maintenanceEnd}
                    onChange={(e) => setField("maintenanceEnd", e.target.value)}
                  />
                  {errors.maintenanceEnd && (
                    <span className="e-field-err">{errors.maintenanceEnd}</span>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        <div
          className="e-head-actions"
          style={{ justifyContent: "space-between", flexWrap: "wrap" }}
        >
          <div className="e-head-actions">
            <button
              type="submit"
              className="e-btn e-btn-primary"
              disabled={submitting}
            >
              <Save size={17} />
              {submitting
                ? "Saving..."
                : isEdit
                ? "Save Cell Changes"
                : "Create Cell"}
            </button>
            <Link to="/employee/cells" className="e-btn e-btn-outline">
              Cancel
            </Link>
          </div>

          {isEdit && (
            <button
              type="button"
              className="e-btn e-btn-danger"
              disabled={submitting}
              onClick={handleRemoveCell}
            >
              <Trash2 size={16} />
              Remove Cell
            </button>
          )}
        </div>
      </form>
    </div>
  );
}