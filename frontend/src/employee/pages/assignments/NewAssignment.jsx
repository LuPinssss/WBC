import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Send,
  ShieldCheck,
  Search,
  Building2,
  Layers,
  ChevronRight,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";

export default function AssignmentForm() {
  const [searchParams] = useSearchParams();
  const {
    prisoners,
    cells,
    evaluateCellForPrisoner,
    getCellRecommendations,
    requestAssignment,
  } = usePrisoners();

  const activePrisoners = useMemo(
    () => prisoners.filter((p) => p.status !== "Released"),
    [prisoners]
  );

  const initialPrisonerId = searchParams.get("prisoner") || "";
  const [prisonerId, setPrisonerId] = useState(initialPrisonerId);
  const [prisonerSearch, setPrisonerSearch] = useState(() => {
    const found = activePrisoners.find((p) => p.id === initialPrisonerId);
    return found
      ? `${found.id} — ${found.firstName} ${found.lastName} (${found.classification})`
      : "";
  });
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef(null);

  const [selectedCellId, setSelectedCellId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitNotice, setSubmitNotice] = useState(null);

  // Drill-down state for Facility Cells: Building -> Block -> Cells
  const [drillBuilding, setDrillBuilding] = useState(null);
  const [drillBlock, setDrillBlock] = useState(null);

  useEffect(() => {
    function onDocDown(e) {
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(e.target)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const filteredPrisoners = useMemo(() => {
    const q = prisonerSearch.trim().toLowerCase();
    if (!q) return activePrisoners;
    return activePrisoners.filter((p) =>
      `${p.id} ${p.firstName} ${p.lastName} ${p.classification} ${
        p.currentCell || "unassigned"
      }`
        .toLowerCase()
        .includes(q)
    );
  }, [activePrisoners, prisonerSearch]);

  const selectedPrisoner = prisoners.find((p) => p.id === prisonerId) || null;
  const recommendations = useMemo(
    () => (prisonerId ? getCellRecommendations(prisonerId) : []),
    [prisonerId, cells, prisoners]
  );

  const facilityCells = useMemo(
    () => cells.filter((c) => !c.isTempHolding),
    [cells]
  );

  const buildingGroups = useMemo(() => {
    const map = new Map();
    facilityCells.forEach((c) => {
      const bName = c.building?.trim() || "Unassigned Building";
      const blName = c.block?.trim() || "General Block";
      if (!map.has(bName)) map.set(bName, new Map());
      const blockMap = map.get(bName);
      if (!blockMap.has(blName)) blockMap.set(blName, []);
      blockMap.get(blName).push(c);
    });
    return Array.from(map.entries()).map(([building, blockMap]) => {
      const blocks = Array.from(blockMap.entries()).map(([block, list]) => ({
        block,
        cells: list,
      }));
      const totalCells = blocks.reduce((acc, b) => acc + b.cells.length, 0);
      return { building, blocks, totalCells };
    });
  }, [facilityCells]);

  const activeBuildingObj = useMemo(
    () => buildingGroups.find((g) => g.building === drillBuilding) || null,
    [buildingGroups, drillBuilding]
  );

  const activeBlockObj = useMemo(
    () =>
      activeBuildingObj?.blocks.find((bl) => bl.block === drillBlock) || null,
    [activeBuildingObj, drillBlock]
  );

  const selectedEvaluation =
    prisonerId && selectedCellId
      ? evaluateCellForPrisoner(prisonerId, selectedCellId)
      : null;

  function handleSelectPrisoner(p) {
    setPrisonerId(p.id);
    setPrisonerSearch(
      `${p.id} — ${p.firstName} ${p.lastName} (${p.classification})`
    );
    setDropdownOpen(false);
    setSelectedCellId("");
    setError("");
    setSubmitNotice(null);
  }

  function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!prisonerId) {
      setError("Search and select a prisoner first.");
      return;
    }
    if (!selectedCellId) {
      setError("Select a compatible destination cell.");
      return;
    }
    if (!reason.trim()) {
      setError("Provide an assignment or transfer reason.");
      return;
    }

    const res = requestAssignment({
      prisonerId,
      toCellId: selectedCellId,
      reason,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setSubmitNotice({
      id: res.record.id,
      prisonerLabel: `${selectedPrisoner.firstName} ${selectedPrisoner.lastName} (${selectedPrisoner.id})`,
      toCellId: res.record.toCellId,
      status: res.record.status,
    });
    setPrisonerId("");
    setPrisonerSearch("");
    setSelectedCellId("");
    setReason("");
  }

  const topRec = recommendations[0] || null;
  const secondaryRecs = recommendations.slice(1, 3);

  return (
    <div className="e-page">
      <Link to="/employee/assignments" className="e-back-link">
        <ArrowLeft size={16} /> Back to Cell Assignments
      </Link>

      <div className="e-head-row">
        <div>
          <h1>Assign / Transfer Prisoner</h1>
          <p>
            Select an inmate on the left and choose a compatible destination
            cell on the right.
          </p>
        </div>
      </div>

      {submitNotice && (
        <div
          className={`e-alert-box ${
            submitNotice.status === "Pending" ? "" : "is-success"
          }`}
          role="status"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <span>
            <CheckCircle2
              size={15}
              style={{ verticalAlign: "text-bottom", marginRight: 6 }}
            />
            <strong>{submitNotice.id}</strong> submitted for{" "}
            <strong>{submitNotice.prisonerLabel}</strong> →{" "}
            <strong>{submitNotice.toCellId}</strong> (Status:{" "}
            <strong>{submitNotice.status}</strong>). Ready for next prisoner
            assignment.
          </span>
          <Link
            to="/employee/assignments"
            className="e-btn e-btn-outline"
            style={{ padding: "6px 12px", fontSize: "13px" }}
          >
            View Assignment List
          </Link>
        </div>
      )}

      {error && (
        <div className="e-alert-box is-danger" role="alert">
          {error}
        </div>
      )}

      {/* Split-Screen Workspace */}
      <form
        onSubmit={handleSubmit}
        noValidate
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))",
          gap: "20px",
          alignItems: "start",
        }}
      >
        {/* LEFT COLUMN: Prisoner Selection + Assignment Confirmation */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <section className="e-card">
            <h2>Target Prisoner</h2>
            <div className="e-field" ref={searchWrapRef}>
              <label htmlFor="prisonerSearchInput">
                Search by Name, ID, or Security Level{" "}
                <span className="e-req">*</span>
              </label>
              <div className="e-combo-wrap">
                <div className="e-search-box" style={{ maxWidth: "100%" }}>
                  <Search size={16} aria-hidden="true" />
                  <input
                    id="prisonerSearchInput"
                    type="text"
                    className="e-input"
                    placeholder="Type prisoner name, ID (e.g. P-2026-003), or Unassigned..."
                    value={prisonerSearch}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setPrisonerSearch(e.target.value);
                      setDropdownOpen(true);
                      if (prisonerId) {
                        setPrisonerId("");
                        setSelectedCellId("");
                      }
                      setError("");
                    }}
                  />
                </div>

                {dropdownOpen && (
                  <div className="e-combo-menu">
                    {filteredPrisoners.length === 0 ? (
                      <div className="e-combo-empty">
                        No active prisoners match "{prisonerSearch}".
                      </div>
                    ) : (
                      filteredPrisoners.map((p) => (
                        <button
                          type="button"
                          key={p.id}
                          className="e-combo-item"
                          onClick={() => handleSelectPrisoner(p)}
                        >
                          <span>
                            <strong>{p.id}</strong> — {p.firstName} {p.lastName}
                          </span>
                          <span className="e-soft">
                            {p.classification} •{" "}
                            {p.currentCell
                              ? `Cell ${p.currentCell}`
                              : "Unassigned"}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {selectedPrisoner && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "12px",
                  marginTop: "14px",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  background: "var(--e-bg)",
                  border: "1px solid rgba(26,35,126,0.1)",
                }}
              >
                <div>
                  <div className="e-soft" style={{ fontSize: "12px" }}>
                    Classification
                  </div>
                  <strong>{selectedPrisoner.classification} Security</strong>
                </div>
                <div>
                  <div className="e-soft" style={{ fontSize: "12px" }}>
                    Custody Status
                  </div>
                  <strong>{selectedPrisoner.status}</strong>
                </div>
                <div>
                  <div className="e-soft" style={{ fontSize: "12px" }}>
                    Current Cell
                  </div>
                  <strong>
                    {selectedPrisoner.currentCell || "Unassigned (New Placement)"}
                  </strong>
                </div>
                <div>
                  <div className="e-soft" style={{ fontSize: "12px" }}>
                    Primary Offense
                  </div>
                  <strong>{selectedPrisoner.offense}</strong>
                </div>
              </div>
            )}
          </section>

          <section className="e-card">
            <h2>Assignment Details & Submission</h2>

            {!selectedPrisoner || !selectedCellId || !selectedEvaluation ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Select a prisoner above and pick a destination cell from the
                right panel to review validation checks and submit.
              </p>
            ) : (
              <>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "var(--e-bg)",
                    border: "1px solid rgba(26,35,126,0.12)",
                    marginBottom: "14px",
                    fontSize: "13px",
                  }}
                >
                  Selected Destination: <strong>{selectedCellId}</strong> (
                  {selectedPrisoner.currentCell
                    ? `Transfer from ${selectedPrisoner.currentCell}`
                    : "New Placement"}
                  )
                </div>

                {selectedEvaluation.warnings.length > 0 && (
                  <div className="e-alert-box" style={{ marginBottom: "14px" }}>
                    <strong>
                      <AlertTriangle
                        size={15}
                        style={{ verticalAlign: "text-bottom", marginRight: 5 }}
                      />
                      Advisory / Housing Notice:
                    </strong>
                    <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
                      {selectedEvaluation.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="e-alert-box" style={{ marginBottom: "14px" }}>
                  <ShieldCheck
                    size={15}
                    style={{ verticalAlign: "text-bottom", marginRight: 6 }}
                  />
                  {selectedEvaluation.requiresApproval ? (
                    <span>
                      <strong>Supervisor Approval Required:</strong> Because this
                      involves a{" "}
                      {selectedPrisoner.classification === "Maximum"
                        ? "Maximum security inmate"
                        : selectedPrisoner.status === "Isolation"
                        ? "Isolation inmate"
                        : selectedEvaluation.warnings.length > 0
                        ? "housing/separation warning"
                        : "cell transfer"}
                      , this request will be queued as <strong>Pending</strong>{" "}
                      until approved.
                    </span>
                  ) : (
                    <span>
                      <strong>Direct Placement Eligible:</strong> Standard
                      placement passes all checks and will take effect
                      immediately upon submission.
                    </span>
                  )}
                </div>

                <div className="e-field">
                  <label htmlFor="assignmentReason">
                    Assignment / Transfer Reason{" "}
                    <span className="e-req">*</span>
                  </label>
                  <textarea
                    id="assignmentReason"
                    rows={3}
                    className="e-textarea"
                    placeholder="Document intake placement reason, security review, or cell transfer justification..."
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setError("");
                    }}
                  />
                </div>

                <div className="e-head-actions" style={{ marginTop: "16px" }}>
                  <button type="submit" className="e-btn e-btn-primary">
                    <Send size={16} />
                    {selectedEvaluation.requiresApproval
                      ? "Submit for Approval"
                      : "Confirm & Assign Cell"}
                  </button>
                  <Link
                    to="/employee/assignments"
                    className="e-btn e-btn-outline"
                  >
                    Cancel
                  </Link>
                </div>
              </>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Ranked Cell Recommendations + Facility Cell Drill-Down */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <section className="e-card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                marginBottom: "12px",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <Sparkles size={18} />
                Ranked Cell Recommendations
              </h2>
              <span className="e-soft" style={{ fontSize: "12px" }}>
                Sorted by security, housing & capacity
              </span>
            </div>

            {!selectedPrisoner ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Select a prisoner on the left to view ranked compatible cells.
              </p>
            ) : recommendations.length === 0 ? (
              <div className="e-alert-box is-danger">
                No eligible cells are currently available for{" "}
                <strong>
                  {selectedPrisoner.firstName} {selectedPrisoner.lastName}
                </strong>{" "}
                ({selectedPrisoner.classification} Security). Create a compatible
                cell in{" "}
                <Link to="/employee/cells/new" style={{ fontWeight: 600 }}>
                  Cell Management
                </Link>
                .
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                {/* Rank #1 Full-Size Card */}
                {topRec &&
                  (() => {
                    const isPicked = selectedCellId === topRec.cellId;
                    return (
                      <div
                        key={topRec.cellId}
                        style={{
                          border: isPicked
                            ? "2px solid var(--e-indigo)"
                            : "1px solid var(--e-border)",
                          borderRadius: "12px",
                          padding: "16px",
                          background: "var(--e-surface)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                            flexWrap: "wrap",
                            marginBottom: "8px",
                          }}
                        >
                          <div>
                            <span className="e-badge e-badge-success">
                              Rank #1 • Match {topRec.score}%
                            </span>{" "}
                            <strong
                              style={{ fontSize: "16px", marginLeft: "6px" }}
                            >
                              {topRec.cell.id} — {topRec.cell.name}
                            </strong>
                            <div
                              className="e-soft"
                              style={{ marginTop: "4px", fontSize: "12px" }}
                            >
                              {topRec.cell.building || "Unassigned Building"} •{" "}
                              {topRec.cell.block || "General Block"} •{" "}
                              {topRec.cell.classification} •{" "}
                              {topRec.cell.occupants.length}/
                              {topRec.cell.capacity} occupied
                            </div>
                          </div>

                          <button
                            type="button"
                            className={`e-btn ${
                              isPicked ? "e-btn-primary" : "e-btn-outline"
                            }`}
                            style={{ padding: "6px 14px", fontSize: "13px" }}
                            onClick={() => {
                              setSelectedCellId(topRec.cellId);
                              setError("");
                            }}
                          >
                            {isPicked ? "Selected" : "Select Cell"}
                          </button>
                        </div>

                        <ul
                          style={{
                            margin: "4px 0 0",
                            paddingLeft: "18px",
                            fontSize: "13px",
                          }}
                        >
                          {topRec.reasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>

                        {topRec.warnings.length > 0 && (
                          <div
                            style={{
                              marginTop: "6px",
                              fontSize: "12px",
                              color: "#9A3412",
                            }}
                          >
                            <AlertTriangle
                              size={13}
                              style={{
                                verticalAlign: "text-bottom",
                                marginRight: 4,
                              }}
                            />
                            {topRec.warnings.join(" • ")}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* Rank #2 & #3 Compact Cards */}
                {secondaryRecs.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    {secondaryRecs.map((rec, idx) => {
                      const isPicked = selectedCellId === rec.cellId;
                      return (
                        <div
                          key={rec.cellId}
                          style={{
                            border: isPicked
                              ? "2px solid var(--e-indigo)"
                              : "1px solid var(--e-border)",
                            borderRadius: "10px",
                            padding: "10px 14px",
                            background: "var(--e-surface)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                          }}
                        >
                          <div>
                            <div style={{ fontSize: "13px" }}>
                              <span
                                className="e-badge e-badge-neutral"
                                style={{ marginRight: "6px" }}
                              >
                                Rank #{idx + 2}
                              </span>
                              <strong>
                                {rec.cell.id} ({rec.cell.name})
                              </strong>
                            </div>
                            <div
                              className="e-soft"
                              style={{ fontSize: "12px", marginTop: "3px" }}
                            >
                              {rec.cell.building || "Unassigned Building"} •{" "}
                              {rec.cell.block || "General Block"}
                            </div>
                          </div>

                          <button
                            type="button"
                            className={`e-btn ${
                              isPicked ? "e-btn-primary" : "e-btn-outline"
                            }`}
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() => {
                              setSelectedCellId(rec.cellId);
                              setError("");
                            }}
                          >
                            {isPicked ? "Selected" : "Select"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* All Facility Cells Drill-Down (Building -> Block -> Cells) */}
          <section className="e-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                marginBottom: "12px",
              }}
            >
              <h2 style={{ margin: 0 }}>
                All Facility Cells (Compatibility Check)
              </h2>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "13px",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setDrillBuilding(null);
                    setDrillBlock(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    color: drillBuilding ? "var(--e-indigo)" : "inherit",
                    fontWeight: 600,
                    cursor: drillBuilding ? "pointer" : "default",
                    textDecoration: drillBuilding ? "underline" : "none",
                  }}
                >
                  All Buildings
                </button>
                {drillBuilding && (
                  <>
                    <ChevronRight size={14} />
                    <button
                      type="button"
                      onClick={() => setDrillBlock(null)}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: drillBlock ? "var(--e-indigo)" : "inherit",
                        fontWeight: 600,
                        cursor: drillBlock ? "pointer" : "default",
                        textDecoration: drillBlock ? "underline" : "none",
                      }}
                    >
                      {drillBuilding}
                    </button>
                  </>
                )}
                {drillBlock && (
                  <>
                    <ChevronRight size={14} />
                    <strong>{drillBlock}</strong>
                  </>
                )}
              </div>
            </div>

            {!selectedPrisoner ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Select a prisoner on the left to check cell compatibility by
                building and block.
              </p>
            ) : facilityCells.length === 0 ? (
              <p className="e-empty">No facility cells created yet.</p>
            ) : !activeBuildingObj ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                  gap: "12px",
                }}
              >
                {buildingGroups.map((g) => (
                  <button
                    key={g.building}
                    type="button"
                    onClick={() => {
                      setDrillBuilding(g.building);
                      setDrillBlock(null);
                    }}
                    style={{
                      textAlign: "left",
                      padding: "14px",
                      borderRadius: "10px",
                      border: "1px solid var(--e-border)",
                      background: "var(--e-surface)",
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        fontWeight: 700,
                        color: "var(--e-indigo)",
                        marginBottom: "4px",
                      }}
                    >
                      <Building2 size={17} />
                      {g.building}
                    </div>
                    <div className="e-soft" style={{ fontSize: "12px" }}>
                      {g.blocks.length} block(s) • {g.totalCells} cell(s)
                    </div>
                  </button>
                ))}
              </div>
            ) : !activeBlockObj ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                  gap: "12px",
                }}
              >
                {activeBuildingObj.blocks.map((bl) => (
                  <button
                    key={bl.block}
                    type="button"
                    onClick={() => setDrillBlock(bl.block)}
                    style={{
                      textAlign: "left",
                      padding: "14px",
                      borderRadius: "10px",
                      border: "1px solid var(--e-border)",
                      background: "var(--e-surface)",
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        fontWeight: 700,
                        color: "var(--e-indigo)",
                        marginBottom: "4px",
                      }}
                    >
                      <Layers size={17} />
                      {bl.block}
                    </div>
                    <div className="e-soft" style={{ fontSize: "12px" }}>
                      {bl.cells.length} cell(s) in {activeBuildingObj.building}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                  gap: "12px",
                }}
              >
                {activeBlockObj.cells.map((cell) => {
                  const check = evaluateCellForPrisoner(
                    selectedPrisoner.id,
                    cell.id
                  );
                  const isPicked = selectedCellId === cell.id;

                  return (
                    <div
                      key={cell.id}
                      style={{
                        border: isPicked
                          ? "2px solid var(--e-indigo)"
                          : "1px solid rgba(26,35,126,0.14)",
                        borderRadius: "10px",
                        padding: "12px",
                        opacity: check.eligible ? 1 : 0.65,
                        background: "var(--e-surface)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "4px",
                        }}
                      >
                        <strong>
                          {cell.id} — {cell.name}
                        </strong>
                        <span className="e-badge e-badge-neutral">
                          {cell.classification}
                        </span>
                      </div>

                      <div
                        className="e-soft"
                        style={{ fontSize: "12px", marginBottom: "8px" }}
                      >
                        Occupancy: {cell.occupants.length}/{cell.capacity} •{" "}
                        {cell.isSingleCell ? "Single Cell" : "Shared Unit"} •{" "}
                        {cell.status}
                      </div>

                      {!check.eligible ? (
                        <div style={{ fontSize: "12px", color: "#C62828" }}>
                          <Ban
                            size={12}
                            style={{
                              verticalAlign: "text-bottom",
                              marginRight: 4,
                            }}
                          />
                          {check.blockers[0]}
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`e-btn ${
                            isPicked ? "e-btn-primary" : "e-btn-outline"
                          }`}
                          style={{
                            width: "100%",
                            justifyContent: "center",
                            padding: "6px 10px",
                            fontSize: "12px",
                          }}
                          onClick={() => {
                            setSelectedCellId(cell.id);
                            setError("");
                          }}
                        >
                          {isPicked ? "Selected Destination" : `Choose ${cell.id}`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </form>
    </div>
  );
}