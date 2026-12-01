import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Building2, Layers, ChevronRight } from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { getTankClass, renderCellGenderBadge } from "./CellList";

function FormatDelta({ value, suffix = "" }) {
  const num = Number(value || 0);
  if (!num) return null;
  const sign = num > 0 ? `+${num}` : `${num}`;
  return (
    <span className="e-delta-pill">
      {sign}
      {suffix ? ` ${suffix}` : ""}
    </span>
  );
}

export default function CellOccupancy() {
  const { cells, buildings, dailyStats } = usePrisoners();
  const location = useLocation();

  const [selectedBuilding, setSelectedBuilding] = useState(
    () => location.state?.fromOccupancy?.building ?? location.state?.building ?? null
  );
  const [selectedBlock, setSelectedBlock] = useState(
    () => location.state?.fromOccupancy?.block ?? location.state?.block ?? null
  );

  const regularCells = Array.isArray(cells)
    ? cells.filter((c) => !c.isTempHolding && c.status !== "Inactive")
    : [];
  const activeCells = regularCells.filter((c) => c.status !== "Maintenance");

  const totalCapacity = activeCells.reduce(
    (sum, c) => sum + (Number(c.capacity) || 0),
    0
  );
  const totalOccupied = activeCells.reduce(
    (sum, c) => sum + (Array.isArray(c.occupants) ? c.occupants.length : 0),
    0
  );
  const totalAvailable = Math.max(0, totalCapacity - totalOccupied);
  const occupancyPct =
    totalCapacity > 0 ? Math.round((totalOccupied / totalCapacity) * 100) : 0;

  const buildingNames = Array.from(
    new Set([
      ...(Array.isArray(buildings) ? buildings.map((b) => b.name) : []),
      ...regularCells.map((c) => c.building || "Unassigned Building"),
    ])
  );

  const blocksInSelectedBuilding = selectedBuilding
    ? Array.from(
        new Set([
          ...(buildings.find((b) => b.name === selectedBuilding)?.blocks || []),
          ...regularCells
            .filter(
              (c) => (c.building || "Unassigned Building") === selectedBuilding
            )
            .map((c) => c.block || "Unassigned Block"),
        ])
      )
    : [];

  const cellsInSelectedBlock =
    selectedBuilding && selectedBlock
      ? regularCells.filter(
          (c) =>
            (c.building || "Unassigned Building") === selectedBuilding &&
            (c.block || "Unassigned Block") === selectedBlock
        )
      : [];

  return (
    <div className="e-page">
      <Link to="/employee/cells" className="e-back-link">
        <ArrowLeft size={16} /> Back to Cell Management
      </Link>

      <header className="e-page-head">
        <h1>Cell Occupancy Overview</h1>
        <p>
          Drill down by Building {"->"} Block {"->"} Cell to inspect bed availability across your facility layout.
        </p>
      </header>

      <section className="e-summary" style={{ marginBottom: "32px" }}>
        <div className="e-stat">
          <div className="e-stat-top">
            <div className="e-stat-value">{totalCapacity}</div>
            <FormatDelta value={dailyStats?.cellsDelta} suffix="cells" />
          </div>
          <div className="e-stat-label">Total Active Capacity</div>
          <div className="e-stat-note">Excludes cells in maintenance</div>
        </div>

        <div className="e-stat">
          <div className="e-stat-top">
            <div className="e-stat-value">{totalOccupied}</div>
            <FormatDelta value={dailyStats?.occupiedDelta} />
          </div>
          <div className="e-stat-label">Occupied Spaces</div>
          <div className="e-stat-note">{occupancyPct}% overall utilization</div>
        </div>

        <div className="e-stat">
          <div className="e-stat-top">
            <div className="e-stat-value">{totalAvailable}</div>
            <FormatDelta value={dailyStats?.availableSpacesDelta} />
          </div>
          <div className="e-stat-label">Available Spaces</div>
          <div className="e-stat-note">Ready for assignment</div>
        </div>

        <div className="e-stat">
          <div className="e-stat-top">
            <div className="e-stat-value">
              {regularCells.filter((c) => c.status === "Maintenance").length}
            </div>
            <FormatDelta value={dailyStats?.maintenanceTransfers} suffix="moved" />
          </div>
          <div className="e-stat-label">Maintenance Cells</div>
          <div className="e-stat-note">Temporarily offline</div>
        </div>
      </section>

      {/* Breadcrumb Navigation for Drill-Down */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          flexWrap: "wrap",
          marginBottom: "18px",
        }}
      >
        <button
          type="button"
          className={`e-btn ${!selectedBuilding ? "e-btn-primary" : "e-btn-outline"}`}
          onClick={() => {
            setSelectedBuilding(null);
            setSelectedBlock(null);
          }}
        >
          1. Buildings ({buildingNames.length})
        </button>

        {selectedBuilding && (
          <>
            <ChevronRight size={16} className="e-soft" />
            <button
              type="button"
              className={`e-btn ${!selectedBlock ? "e-btn-primary" : "e-btn-outline"}`}
              onClick={() => setSelectedBlock(null)}
            >
              2. {selectedBuilding} - Blocks ({blocksInSelectedBuilding.length})
            </button>
          </>
        )}

        {selectedBuilding && selectedBlock && (
          <>
            <ChevronRight size={16} className="e-soft" />
            <span className="e-btn e-btn-primary" style={{ cursor: "default" }}>
              3. {selectedBlock} - Cells ({cellsInSelectedBlock.length})
            </span>
          </>
        )}
      </div>

      {/* Step 1: Building Cards */}
      {!selectedBuilding && (
        <div className="e-actions">
          {buildingNames.map((bName) => {
            const bCells = regularCells.filter(
              (c) => (c.building || "Unassigned Building") === bName
            );
            const bActive = bCells.filter((c) => c.status !== "Maintenance");
            const bCap = bActive.reduce(
              (s, c) => s + (Number(c.capacity) || 0),
              0
            );
            const bOcc = bActive.reduce(
              (s, c) =>
                s + (Array.isArray(c.occupants) ? c.occupants.length : 0),
              0
            );
            const blockCount = Array.from(
              new Set([
                ...(buildings.find((b) => b.name === bName)?.blocks || []),
                ...bCells.map((c) => c.block || "Unassigned Block"),
              ])
            ).length;

            return (
              <button
                type="button"
                key={bName}
                className="e-action"
                style={{
                  border: "none",
                  textAlign: "left",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
                onClick={() => setSelectedBuilding(bName)}
              >
                <span className="e-action-title">
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <Building2 size={19} />
                    {bName}
                  </span>
                  <ChevronRight size={18} />
                </span>
                <span className="e-action-text">
                  {blockCount} block(s) • {bCells.length} cell(s) •{" "}
                  <strong>
                    {bOcc} / {bCap}
                  </strong>{" "}
                  beds occupied
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Step 2: Block Cards inside Selected Building */}
      {selectedBuilding && !selectedBlock && (
        <div className="e-actions">
          {blocksInSelectedBuilding.length === 0 ? (
            <p className="e-empty">No blocks added under {selectedBuilding} yet.</p>
          ) : (
            blocksInSelectedBuilding.map((blName) => {
              const blCells = regularCells.filter(
                (c) =>
                  (c.building || "Unassigned Building") === selectedBuilding &&
                  (c.block || "Unassigned Block") === blName
              );
              const blActive = blCells.filter((c) => c.status !== "Maintenance");
              const blCap = blActive.reduce(
                (s, c) => s + (Number(c.capacity) || 0),
                0
              );
              const blOcc = blActive.reduce(
                (s, c) =>
                  s + (Array.isArray(c.occupants) ? c.occupants.length : 0),
                0
              );

              return (
                <button
                  type="button"
                  key={blName}
                  className="e-action"
                  style={{
                    border: "none",
                    textAlign: "left",
                    cursor: "pointer",
                    fontFamily: "inherit",
                  }}
                  onClick={() => setSelectedBlock(blName)}
                >
                  <span className="e-action-title">
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <Layers size={19} />
                      {blName}
                    </span>
                    <ChevronRight size={18} />
                  </span>
                  <span className="e-action-text">
                    {blCells.length} cell(s) •{" "}
                    <strong>
                      {blOcc} / {blCap}
                    </strong>{" "}
                    beds occupied
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Step 3: Cell Cards inside Selected Block */}
      {selectedBuilding && selectedBlock && (
        <section className="e-card">
          <h2>
            {selectedBuilding} {"->"} {selectedBlock}
          </h2>
          {cellsInSelectedBlock.length === 0 ? (
            <p className="e-empty">No cells placed in this block yet.</p>
          ) : (
            <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
              {cellsInSelectedBlock.map((c) => {
                const occCount = Array.isArray(c.occupants)
                  ? c.occupants.length
                  : 0;
                const capCount = Number(c.capacity) || 0;
                const pct =
                  capCount > 0
                    ? Math.min(100, Math.round((occCount / capCount) * 100))
                    : 0;
                const secLabel =
                  c.securityLevel || c.classification || "Medium";

                return (
                  <Link
                    key={c.id}
                    to={`/employee/cells/${c.id}`}
                    state={{
                      fromOccupancy: {
                        building: selectedBuilding,
                        block: selectedBlock,
                      },
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "14px 18px",
                      borderRadius: "12px",
                      background: "var(--e-bg)",
                      border: "1px solid rgba(26,35,126,0.16)",
                      textDecoration: "none",
                      color: "inherit",
                    }}
                  >
                    <div className={getTankClass(c)}>
                      <div
                        className="e-cell-liquid"
                        style={{
                          height: `${c.status === "Maintenance" ? 100 : pct}%`,
                        }}
                      />
                      <span className="e-cell-tank-label">
                        {c.status === "Maintenance"
                          ? "MAINT"
                          : `${occCount}/${capCount}`}
                      </span>
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 600 }}>{c.displayId || c.id}</span>
                        {renderCellGenderBadge(c.gender)}
                      </div>
                      <div style={{ fontSize: "14px" }}>{c.name}</div>
                      <div className="e-soft" style={{ fontSize: "12px" }}>
                        {secLabel} • {c.status}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}