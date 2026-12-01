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
import {
  usePrisoners,
  formatDisplayId,
  isClassificationCompatible,
  normalizeCellGender,
} from "../../data/PrisonerContext";
import { renderCellGenderBadge } from "../cells/CellList";

function sourceBadgeClass(source) {
  if (source === "Gemini") return "e-badge e-badge-success";
  if (source === "Cache") return "e-badge e-badge-info";
  return "e-badge e-badge-neutral";
}

export default function NewAssignment() {
  const [searchParams] = useSearchParams();
  const {
    prisoners,
    cells,
    getActiveRestrictionsForPrisoner,
    getCellRecommendations,
    submitCellAssignment,
  } = usePrisoners();

  const assignablePrisoners = useMemo(
    () =>
      prisoners.filter(
        (p) =>
          p.status === "Active" &&
          String(p.legalStatus || "").toLowerCase() !== "released"
      ),
    [prisoners]
  );

  const initialPrisonerId = Number(searchParams.get("prisoner") || 0) || null;
  const [prisonerId, setPrisonerId] = useState(initialPrisonerId);
  const [prisonerSearch, setPrisonerSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef(null);

  useEffect(() => {
    if (!initialPrisonerId || prisonerSearch) return;
    const found = assignablePrisoners.find(
      (p) => Number(p.id) === initialPrisonerId || Number(p.prisonerID) === initialPrisonerId
    );
    if (found) {
      setPrisonerSearch(
        `${found.displayId || found.id} — ${found.firstName} ${found.lastName} (${found.classification})`
      );
    }
  }, [initialPrisonerId, assignablePrisoners, prisonerSearch]);

  const [selectedCellId, setSelectedCellId] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitNotice, setSubmitNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState("");
  const [recMeta, setRecMeta] = useState({
    recommendationId: null,
    source: null,
    fallbackReason: null,
    items: [],
  });

  const [drillBuilding, setDrillBuilding] = useState(null);
  const [drillBlock, setDrillBlock] = useState(null);

  useEffect(() => {
    function onDocDown(e) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

      const cellsRef = useRef(cells);
      const getRecsRef = useRef(getCellRecommendations);
      cellsRef.current = cells;
      getRecsRef.current = getCellRecommendations;

      const selectedPrisoner = useMemo(
        () =>
          prisonerId
            ? prisoners.find(
                (p) =>
                  Number(p.id) === Number(prisonerId) ||
                  Number(p.prisonerID) === Number(prisonerId)
              ) || null
            : null,
        [prisoners, prisonerId]
      );

      useEffect(() => {
        let active = true;
        if (!prisonerId) {
          setRecMeta({
            recommendationId: null,
            source: null,
            fallbackReason: null,
            items: [],
          });
          setRecError("");
          setRecLoading(false);
          return;
        }

        setRecLoading(true);
        setRecError("");

        const timer = setTimeout(() => {
          getRecsRef.current(prisonerId)
            .then((res) => {
              if (!active) return;
              const cellMap = new Map(cellsRef.current.map((c) => [Number(c.id), c]));
              const hydrated = (res.recommendations || []).map((r) => ({
                ...r,
                cellId: Number(r.cellId),
                cell: cellMap.get(Number(r.cellId)) || null,
              }));
              setRecMeta({
                recommendationId: res.recommendationId,
                source: res.source || "RuleFallback",
                fallbackReason: res.fallbackReason || null,
                items: hydrated,
              });
              if (!res.ok && res.error) {
                setRecError(res.error);
              }
            })
            .catch((err) => {
              if (!active) return;
              setRecError(err?.message || "Failed to load cell recommendations.");
            })
            .finally(() => {
              if (active) setRecLoading(false);
            });
        }, 300);

        return () => {
          active = false;
          clearTimeout(timer);
        };
      }, [prisonerId]);
  const filteredPrisoners = useMemo(() => {
    const q = prisonerSearch.trim().toLowerCase();
    if (!q) return assignablePrisoners;
    return assignablePrisoners.filter((p) => {
      const code = String(p.displayId || p.id || "").toLowerCase();
      const cellLabel = p.currentCell
        ? formatDisplayId("C", p.currentCell).toLowerCase()
        : "unassigned";
      return `${code} ${p.id} ${p.firstName} ${p.lastName} ${p.classification} ${cellLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [assignablePrisoners, prisonerSearch]);

  const facilityCells = useMemo(
    () =>
      cells.filter(
        (c) => !c.isTempHolding && String(c.status).toLowerCase() !== "inactive"
      ),
    [cells]
  );

  const buildingGroups = useMemo(() => {
    const map = new Map();
    facilityCells.forEach((c) => {
      const bName = c.building?.trim() || "Main Building";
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
    () => activeBuildingObj?.blocks.find((bl) => bl.block === drillBlock) || null,
    [activeBuildingObj, drillBlock]
  );

  const activeRulesForPrisoner = useMemo(
    () => (selectedPrisoner ? getActiveRestrictionsForPrisoner(selectedPrisoner.id) : []),
    [selectedPrisoner, getActiveRestrictionsForPrisoner]
  );

  const restrictedPrisonerIds = useMemo(
    () =>
      new Set(
        activeRulesForPrisoner.map((r) =>
          Number(r.prisonerA) === Number(selectedPrisoner?.id)
            ? Number(r.prisonerB)
            : Number(r.prisonerA)
        )
      ),
    [activeRulesForPrisoner, selectedPrisoner]
  );

  function evaluateCell(cell) {
    if (!selectedPrisoner || !cell) {
      return { eligible: false, blockers: ["Select a prisoner first."], warnings: [] };
    }
    const blockers = [];
    const warnings = [];
    const st = String(cell.status || "").toLowerCase();
    const pId = Number(selectedPrisoner.id);

    if (selectedPrisoner.currentCell && Number(selectedPrisoner.currentCell) === Number(cell.id)) {
      blockers.push("Prisoner is already in this cell");
    }
    if (st === "maintenance" || st === "inactive") {
      blockers.push(`Cell is ${cell.status}`);
    }
    if (!cell.capacity || cell.occupants.length >= cell.capacity) {
      blockers.push("At full capacity");
    }
    if (!isClassificationCompatible(selectedPrisoner.classification, cell.classification)) {
      blockers.push(
        `${cell.classification} security does not match ${selectedPrisoner.classification}`
      );
    }
    const pGender = normalizeCellGender(selectedPrisoner.gender);
    if (pGender && cell.gender && pGender !== cell.gender) {
      blockers.push(`Cell is designated for ${cell.gender} prisoners`);
    } else if (
      pGender &&
      !cell.gender &&
      cell.occupants.some((occId) => {
        const occ = prisoners.find((p) => Number(p.id) === Number(occId));
        const occGender = normalizeCellGender(occ?.gender);
        return occGender && occGender !== pGender;
      })
    ) {
      blockers.push("Male and female prisoners cannot share a cell");
    }
    if (
      cell.occupants.some(
        (occId) => Number(occId) !== pId && restrictedPrisonerIds.has(Number(occId))
      )
    ) {
      blockers.push("Separation restriction conflict: cannot share cell with restricted occupant");
    }
    if (
      (selectedPrisoner.classification === "High" ||
        selectedPrisoner.classification === "Maximum" ||
        selectedPrisoner.status === "Isolation" ||
        activeRulesForPrisoner.length > 0) &&
      cell.capacity > 1 &&
      cell.occupants.length > 0
    ) {
      warnings.push("Shared cell with active occupants for high-security/restricted inmate");
    }

    return {
      eligible: blockers.length === 0,
      blockers,
      warnings,
    };
  }

  const selectedCell = useMemo(
    () =>
      selectedCellId != null
        ? cells.find((c) => Number(c.id) === Number(selectedCellId)) || null
        : null,
    [cells, selectedCellId]
  );

  const selectedEvaluation =
    selectedPrisoner && selectedCell ? evaluateCell(selectedCell) : null;

  function handleSelectPrisoner(p) {
    setPrisonerId(Number(p.id));
    setPrisonerSearch(
      `${p.displayId || p.id} — ${p.firstName} ${p.lastName} (${p.classification})`
    );
    setDropdownOpen(false);
    setSelectedCellId(null);
    setError("");
    setSubmitNotice(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!selectedPrisoner) {
      setError("Search and select a prisoner first.");
      return;
    }
    if (!selectedCell) {
      setError("Select a compatible destination cell.");
      return;
    }
    if (!reason.trim()) {
      setError("Provide an assignment or transfer reason.");
      return;
    }

    const evalCheck = evaluateCell(selectedCell);
    if (!evalCheck.eligible) {
      setError(evalCheck.blockers[0] || "Selected cell is not eligible.");
      return;
    }

    setSubmitting(true);
    const res = await submitCellAssignment({
      prisonerId: Number(selectedPrisoner.id),
      toCellId: Number(selectedCell.id),
      reason,
      recommendationId: recMeta.recommendationId,
      recommendedCellIds: recMeta.items.map((x) => Number(x.cellId)),
      recommendationSource: recMeta.source,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Failed to save cell assignment.");
      return;
    }

    setSubmitNotice({
      id: res.record.id,
      prisonerLabel: `${selectedPrisoner.firstName} ${selectedPrisoner.lastName} (${
        selectedPrisoner.displayId || selectedPrisoner.id
      })`,
      toCellLabel: selectedCell.displayId || selectedCell.name || selectedCell.id,
      type: res.record.type,
    });
    setPrisonerId(null);
    setPrisonerSearch("");
    setSelectedCellId(null);
    setReason("");
  }

  const topRec = recMeta.items[0] || null;
  const secondaryRecs = recMeta.items.slice(1, 3);

  return (
    <div className="e-page">
      <Link to="/employee/assignments" className="e-back-link">
        <ArrowLeft size={16} /> Back to Cell Assignments
      </Link>

      <div className="e-head-row">
        <div>
          <h1>Assign / Transfer Prisoner</h1>
          <p>
            Search a prisoner on the left, review AI/rule cell recommendations on the right, and apply direct placement or transfer.
          </p>
        </div>
      </div>

      {submitNotice && (
        <div
          className="e-alert-box is-success"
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
            <strong>{submitNotice.type}</strong> completed for{" "}
            <strong>{submitNotice.prisonerLabel}</strong> →{" "}
            <strong>{submitNotice.toCellLabel}</strong>.
          </span>
          <Link
            to="/employee/assignments/history"
            className="e-btn e-btn-outline"
            style={{ padding: "6px 12px", fontSize: "13px" }}
          >
            View Assignment History
          </Link>
        </div>
      )}

      {error && (
        <div className="e-alert-box is-danger" role="alert">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))",
          gap: "20px",
          alignItems: "start",
        }}
      >
        {/* LEFT COLUMN */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <section className="e-card">
            <h2>Find Prisoner</h2>
            <div className="e-field" ref={searchWrapRef}>
              <label htmlFor="prisonerSearchInput">
                Search by Name, Prisoner ID, or Security Level{" "}
                <span className="e-req">*</span>
              </label>
              <div className="e-combo-wrap">
                <div className="e-search-box" style={{ maxWidth: "100%" }}>
                  <Search size={16} aria-hidden="true" />
                  <input
                    id="prisonerSearchInput"
                    type="text"
                    className="e-input"
                    placeholder="Type prisoner name, ID (e.g. P-2026-0001), or Unassigned..."
                    value={prisonerSearch}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setPrisonerSearch(e.target.value);
                      setDropdownOpen(true);
                      if (prisonerId) {
                        setPrisonerId(null);
                        setSelectedCellId(null);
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
                            <strong>{p.displayId || p.id}</strong> — {p.firstName}{" "}
                            {p.lastName}
                          </span>
                          <span className="e-soft">
                            {p.classification} •{" "}
                            {p.currentCell
                              ? formatDisplayId("C", p.currentCell)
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
                    {selectedPrisoner.currentCell
                      ? formatDisplayId("C", selectedPrisoner.currentCell)
                      : "Unassigned (New Placement)"}
                  </strong>
                </div>
                <div>
                  <div className="e-soft" style={{ fontSize: "12px" }}>
                    Active Restrictions
                  </div>
                  <strong>{activeRulesForPrisoner.length}</strong>
                </div>
              </div>
            )}
          </section>

          <section className="e-card">
            <h2>Direct Assignment / Transfer Details</h2>

            {!selectedPrisoner || !selectedCell || !selectedEvaluation ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Search and select a prisoner above, then pick an eligible destination cell on the right.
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
                  Selected Destination:{" "}
                  <strong>
                    {selectedCell.displayId || selectedCell.id} — {selectedCell.name}
                  </strong>{" "}
                  (
                  {selectedPrisoner.currentCell
                    ? `Transfer from ${formatDisplayId("C", selectedPrisoner.currentCell)}`
                    : "Direct New Placement"}
                  )
                </div>

                {selectedEvaluation.warnings.length > 0 && (
                  <div className="e-alert-box" style={{ marginBottom: "14px" }}>
                    <strong>
                      <AlertTriangle
                        size={15}
                        style={{ verticalAlign: "text-bottom", marginRight: 5 }}
                      />
                      Housing Notice:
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
                  <span>
                    <strong>Atomic Placement / Transfer:</strong> Moves the prisoner immediately in MariaDB and enforces separation restrictions.
                  </span>
                </div>

                <div className="e-field">
                  <label htmlFor="assignmentReason">
                    Assignment / Transfer Reason <span className="e-req">*</span>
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
                  <button
                    type="submit"
                    className="e-btn e-btn-primary"
                    disabled={submitting || !selectedEvaluation.eligible}
                  >
                    <Send size={16} />
                    {submitting
                      ? "Saving..."
                      : selectedPrisoner.currentCell
                      ? "Confirm & Transfer Cell"
                      : "Confirm & Assign Cell"}
                  </button>
                  <Link to="/employee/assignments" className="e-btn e-btn-outline">
                    Cancel
                  </Link>
                </div>
              </>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <section className="e-card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                marginBottom: "12px",
                flexWrap: "wrap",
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

              {selectedPrisoner && !recLoading && recMeta.source && (
                <span className={sourceBadgeClass(recMeta.source)}>
                  Source: {recMeta.source}
                </span>
              )}
            </div>

            {recMeta.fallbackReason && selectedPrisoner && !recLoading && (
              <div className="e-alert-box" style={{ marginBottom: "12px", fontSize: "12px" }}>
                Fallback reason: {recMeta.fallbackReason}
              </div>
            )}

            {recError && (
              <div className="e-alert-box is-danger" style={{ marginBottom: "12px" }}>
                {recError}
              </div>
            )}

            {!selectedPrisoner ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Select a prisoner on the left to view ranked compatible cells.
              </p>
            ) : recLoading ? (
              <p className="e-soft" style={{ margin: 0 }}>
                Evaluating eligible cells and ranking recommendations...
              </p>
            ) : recMeta.items.length === 0 ? (
              <div className="e-alert-box is-danger">
                No eligible cells are currently available for{" "}
                <strong>
                  {selectedPrisoner.firstName} {selectedPrisoner.lastName}
                </strong>{" "}
                ({selectedPrisoner.classification} Security).
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {topRec &&
                  (() => {
                    const isPicked = Number(selectedCellId) === Number(topRec.cellId);
                    const cellObj = topRec.cell;
                    return (
                      <div
                        key={topRec.cellId}
                        style={{
                          border: isPicked
                            ? "2px solid var(--e-indigo)"
                            : "1px solid var(--e-border)",
                          borderRadius: "12px",
                          padding: "16px",
                          background: "transparent",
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
                              Rank #1 • Score {topRec.score}
                            </span>{" "}
                            {renderCellGenderBadge(cellObj?.gender)}{" "}
                            <strong style={{ fontSize: "16px", marginLeft: "6px" }}>
                              {cellObj?.displayId || formatDisplayId("C", topRec.cellId)} —{" "}
                              {topRec.cellNumber || cellObj?.name || `Cell ${topRec.cellId}`}
                            </strong>
                            <div
                              className="e-soft"
                              style={{ marginTop: "4px", fontSize: "12px" }}
                            >
                              {topRec.building} • {topRec.block}
                              {cellObj
                                ? ` • ${cellObj.classification} • ${cellObj.occupants.length}/${cellObj.capacity} occupied`
                                : ""}
                            </div>
                          </div>

                          <button
                            type="button"
                            className={`e-btn ${
                              isPicked ? "e-btn-primary" : "e-btn-outline"
                            }`}
                            style={{ padding: "6px 14px", fontSize: "13px" }}
                            onClick={() => {
                              setSelectedCellId(Number(topRec.cellId));
                              setError("");
                            }}
                          >
                            {isPicked ? "Selected" : "Select Cell"}
                          </button>
                        </div>

                        {topRec.reasons.length > 0 && (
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
                        )}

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

                {secondaryRecs.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    {secondaryRecs.map((rec, idx) => {
                      const isPicked = Number(selectedCellId) === Number(rec.cellId);
                      return (
                        <div
                          key={rec.cellId}
                          style={{
                            border: isPicked
                              ? "2px solid var(--e-indigo)"
                              : "1px solid var(--e-border)",
                            borderRadius: "10px",
                            padding: "10px 14px",
                            background: "transparent",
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
                                Rank #{idx + 2} • {rec.score}
                              </span>
                              <strong>
                                {rec.cellNumber || formatDisplayId("C", rec.cellId)}
                              </strong>
                            </div>
                            <div
                              className="e-soft"
                              style={{ fontSize: "12px", marginTop: "3px" }}
                            >
                              {rec.building} • {rec.block}
                            </div>
                          </div>

                          <button
                            type="button"
                            className={`e-btn ${
                              isPicked ? "e-btn-primary" : "e-btn-outline"
                            }`}
                            style={{ padding: "5px 10px", fontSize: "12px" }}
                            onClick={() => {
                              setSelectedCellId(Number(rec.cellId));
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
                Select a prisoner on the left to check cell compatibility by building and block.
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
                  const check = evaluateCell(cell);
                  const isPicked = Number(selectedCellId) === Number(cell.id);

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
                          gap: "6px",
                          flexWrap: "wrap",
                          marginBottom: "4px",
                        }}
                      >
                        <strong>
                          {cell.displayId || cell.id} — {cell.name}
                        </strong>
                        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                          {renderCellGenderBadge(cell.gender)}
                          <span className="e-badge e-badge-neutral">
                            {cell.classification}
                          </span>
                        </div>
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
                            setSelectedCellId(Number(cell.id));
                            setError("");
                          }}
                        >
                          {isPicked
                            ? "Selected Destination"
                            : `Choose ${cell.displayId || cell.id}`}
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