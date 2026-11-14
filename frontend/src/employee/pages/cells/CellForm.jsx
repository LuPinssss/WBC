import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Save, PlusCircle, AlertTriangle, ArrowRightLeft } from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";

export default function CellForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const {
    cells,
    buildings,
    addBuilding,
    addBlockToBuilding,
    addCell,
    updateCell,
    transferAllForMaintenance,
  } = usePrisoners();

  const existing = isEdit ? cells.find((c) => c.id === id) : null;
  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState(() => {
    if (!existing) {
      return {
        name: "",
        building: "",
        block: "",
        classification: "Medium",
        isSingleCell: false,
        capacity: "4",
        status: "Available",
        maintenanceStart: today,
        maintenanceEnd: "",
      };
    }
    return {
      name: existing.name,
      building: existing.building || "",
      block: existing.block || "",
      classification: existing.classification,
      isSingleCell: Boolean(existing.isSingleCell),
      capacity: String(existing.capacity),
      status: existing.status,
      maintenanceStart: existing.maintenanceStart || today,
      maintenanceEnd: existing.maintenanceEnd || "",
    };
  });

  const [errors, setErrors] = useState({});
  const [bannerError, setBannerError] = useState("");
  const [showMaintTransferPrompt, setShowMaintTransferPrompt] = useState(false);

  const [newBuildingName, setNewBuildingName] = useState("");
  const [newBlockName, setNewBlockName] = useState("");
  const [structureMsg, setStructureMsg] = useState("");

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

  const selectedBuildingObj = buildings.find((b) => b.name === form.building);
  const availableBlocks = selectedBuildingObj ? selectedBuildingObj.blocks : [];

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
    const res = addBlockToBuilding(form.building, newBlockName);
    if (!res.ok) {
      setStructureMsg(res.error);
      return;
    }
    const created = newBlockName.trim();
    setForm((prev) => ({ ...prev, block: created }));
    setNewBlockName("");
    setStructureMsg(`Block "${created}" added to ${form.building}.`);
  }

  function validate() {
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = "Cell name is required.";

    const cap = form.isSingleCell ? 1 : Number(form.capacity);
    if (!form.isSingleCell && (form.capacity === "" || Number.isNaN(cap) || cap < 1 || cap > 20)) {
      nextErrors.capacity = "Enter a valid capacity between 1 and 20.";
    }

    if (isEdit && cap < existing.occupants.length) {
      nextErrors.capacity = `Cannot lower capacity (${cap}) below current occupants (${existing.occupants.length}). Transfer prisoners first.`;
    }

    if (form.status === "Maintenance") {
      if (!form.maintenanceStart) {
        nextErrors.maintenanceStart = "Select a maintenance start date.";
      } else if (form.maintenanceStart < today) {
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

  function handleSubmit(e) {
    e.preventDefault();
    if (!validate()) return;

    const payload = {
      name: form.name.trim(),
      building: form.building,
      block: form.block,
      classification: form.classification,
      isSingleCell: form.isSingleCell,
      capacity: form.isSingleCell ? 1 : Number(form.capacity),
      status: form.status,
      maintenanceStart: form.status === "Maintenance" ? form.maintenanceStart : "",
      maintenanceEnd: form.status === "Maintenance" ? form.maintenanceEnd : "",
    };

    if (!isEdit) {
      const created = addCell(payload);
      navigate(`/employee/cells/${created.id}`);
      return;
    }

    const res = updateCell(existing.id, payload);
    if (!res.ok) {
      setBannerError(res.error);
      if (res.needsMaintenanceTransfer) {
        setShowMaintTransferPrompt(true);
      }
      return;
    }
    navigate(`/employee/cells/${existing.id}`);
  }

  function handleConfirmMaintenanceTransfer() {
    if (!validate()) return;
    const confirmed = window.confirm(
      `Finalize temporary transfer of all ${existing.occupants.length} prisoner(s) out of ${existing.id} and activate Maintenance mode?`
    );
    if (!confirmed) return;

    const pendingEdits = {
      name: form.name.trim(),
      building: form.building,
      block: form.block,
      classification: form.classification,
      isSingleCell: form.isSingleCell,
      capacity: form.isSingleCell ? 1 : Number(form.capacity),
    };

    const res = transferAllForMaintenance(
      existing.id,
      form.maintenanceStart,
      form.maintenanceEnd,
      pendingEdits
    );
    if (res.ok) {
      navigate(`/employee/cells/${existing.id}`);
    }
  }

  return (
    <div className="e-page">
      <Link to="/employee/cells" className="e-back-link">
        <ArrowLeft size={16} /> Back to Cell List
      </Link>

      <div className="e-head-row">
        <div>
          <h1>{isEdit ? `Edit Cell (${existing.id})` : "Create New Cell"}</h1>
          <p>
            Configure cell capacity, security classification, and facility building/block placement.
          </p>
        </div>
      </div>

      {bannerError && (
        <div className="e-alert-box is-danger" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
            <AlertTriangle size={18} />
            Action Blocked
          </div>
          <p style={{ margin: "6px 0 0" }}>{bannerError}</p>

          {showMaintTransferPrompt && isEdit && existing.occupants.length > 0 && (
            <div style={{ marginTop: "12px" }}>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={handleConfirmMaintenanceTransfer}
              >
                <ArrowRightLeft size={16} />
                Transfer All Prisoners (Temporary) & Activate Maintenance
              </button>
            </div>
          )}
        </div>
      )}

      <form className="e-form-stack" onSubmit={handleSubmit} noValidate>
        {/* Section 1: Facility Location */}
        <section className="e-card">
          <h2>1. Facility Building & Block</h2>

          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="buildingSelect">Building</label>
              <select
                id="buildingSelect"
                className="e-select"
                value={form.building}
                onChange={(e) => {
                  setField("building", e.target.value);
                  setField("block", "");
                }}
              >
                <option value="">-- Select Building --</option>
                {buildings.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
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
                disabled={!form.building}
                onChange={(e) => setField("block", e.target.value)}
              >
                <option value="">
                  {form.building ? "-- Select Block --" : "Select a building first"}
                </option>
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
                  placeholder={
                    form.building
                      ? `Add block inside ${form.building}`
                      : "Select a building first"
                  }
                  disabled={!form.building}
                  value={newBlockName}
                  onChange={(e) => setNewBlockName(e.target.value)}
                />
                <button
                  type="button"
                  className="e-btn e-btn-outline"
                  disabled={!form.building}
                  onClick={handleCreateBlock}
                >
                  <PlusCircle size={16} /> Add
                </button>
              </div>
            </div>
          </div>

          {structureMsg && (
            <p style={{ marginTop: "10px", fontSize: "13px", color: "var(--e-indigo)", fontWeight: 500 }}>
              {structureMsg}
            </p>
          )}
        </section>

        {/* Section 2: Cell Specifications & Capacity */}
        <section className="e-card">
          <h2>2. Cell Specifications & Capacity</h2>
          <div className="e-form-grid">
            <div className="e-field">
              <label htmlFor="cellName">
                Cell Name <span className="e-req">*</span>
              </label>
              <input
                id="cellName"
                className={`e-input ${errors.name ? "has-err" : ""}`}
                placeholder="e.g. Isolation Pod 01 or General Unit B"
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
                <option value="Minimum">Minimum Security</option>
                <option value="Medium">Medium Security</option>
                <option value="Maximum">Maximum Security</option>
              </select>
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
                      capacity: checked ? "1" : prev.capacity === "1" ? "2" : prev.capacity,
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
                    min={today}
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

        <div className="e-head-actions">
          <button type="submit" className="e-btn e-btn-primary">
            <Save size={17} />
            {isEdit ? "Save Cell Changes" : "Create Cell"}
          </button>
          <Link to="/employee/cells" className="e-btn e-btn-outline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}