import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  Eye,
  Pencil,
  BarChart2,
  PieChart,
  X,
  ArrowUpRight,
  Wrench,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { AnimatedNumber, DeltaBadge } from "../home";
import { TableSkeleton } from "../../components/Skeleton";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";

const PAGE_SIZE = 8;
const CELL_STATE_KEY = "wbc_cell_list_state";
const STARTER_BUILDING = "Main Building";

function readSavedState() {
  try {
    const raw = sessionStorage.getItem(CELL_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getTankClass(cell) {
  const occupantsCount = Array.isArray(cell.occupants) ? cell.occupants.length : 0;
  if (cell.status === "Maintenance") return "e-cell-tank is-maint";
  const ratio = cell.capacity > 0 ? occupantsCount / cell.capacity : 0;
  if (ratio >= 1) return "e-cell-tank is-full";
  if (ratio >= 0.75) return "e-cell-tank is-near";
  return "e-cell-tank is-available";
}

function statusBadgeClass(status) {
  if (status === "Available") return "e-badge e-badge-success";
  if (status === "Full") return "e-badge e-badge-danger";
  if (status === "Maintenance") return "e-badge-warn";
  return "e-badge e-badge-neutral";
}

function classBadgeClass(level) {
  if (level === "High" || level === "Maximum") return "e-badge e-badge-danger";
  if (level === "Medium") return "e-badge e-badge-info";
  return "e-badge e-badge-neutral";
}

export function renderCellGenderBadge(gender) {
  if (gender === "Female") {
    return <span className="e-badge e-badge-female">For Female</span>;
  }
  if (gender === "Male") {
    return <span className="e-badge e-badge-male">Male</span>;
  }
  return null;
}

export default function CellList() {
  const { cells, prisoners, buildings, dailyStats, loading, error } = usePrisoners();
  const saved = useMemo(() => readSavedState(), []);

  const [query, setQuery] = useState(saved?.query ?? "");
  const debouncedQuery = useDebouncedValue(query, 180);
  const [cellIdFilter, setCellIdFilter] = useState(saved?.cellIdFilter ?? "All");
  const [buildingFilter, setBuildingFilter] = useState(saved?.buildingFilter ?? "All");
  const [blockFilter, setBlockFilter] = useState(saved?.blockFilter ?? "All");
  const [classFilter, setClassFilter] = useState(saved?.classFilter ?? "All");
  const [genderFilter, setGenderFilter] = useState(saved?.genderFilter ?? "All");
  const [statusFilter, setStatusFilter] = useState(saved?.statusFilter ?? "All");
  const [occupancyFilter, setOccupancyFilter] = useState(saved?.occupancyFilter ?? "All");
  const [page, setPage] = useState(saved?.page ?? 1);

  const [quickCellId, setQuickCellId] = useState(null);
  const [showStatsModal, setShowStatsModal] = useState(false);

  const quickCell = useMemo(
    () =>
      cells.find((c) => Number(c.id) === Number(quickCellId) || c.id === quickCellId) ||
      null,
    [cells, quickCellId]
  );

  const buildingOptions = useMemo(() => {
    const set = new Set([STARTER_BUILDING, ...buildings.map((b) => b.name).filter(Boolean)]);
    cells.forEach((c) => {
      if (c.building) set.add(c.building);
    });
    const list = Array.from(set);
    return [STARTER_BUILDING, ...list.filter((b) => b !== STARTER_BUILDING)];
  }, [buildings, cells]);

  const blockOptions = useMemo(() => {
    const set = new Set();
    buildings.forEach((b) => b.blocks.forEach((bl) => {
      if (bl) set.add(bl);
    }));
    cells.forEach((c) => {
      if (c.block) set.add(c.block);
    });
    return Array.from(set);
  }, [buildings, cells]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return cells.filter((c) => {
      const occ = Array.isArray(c.occupants) ? c.occupants.length : 0;
      const cellBuilding = c.building || STARTER_BUILDING;
      const cellBlock = c.block || "";

      const matchesQuery =
        !q ||
        String(c.id).toLowerCase().includes(q) ||
        String(c.displayId || "").toLowerCase().includes(q) ||
        String(c.name || "").toLowerCase().includes(q) ||
        cellBuilding.toLowerCase().includes(q) ||
        cellBlock.toLowerCase().includes(q) ||
        String(c.classification || "").toLowerCase().includes(q) ||
        String(c.gender || "").toLowerCase().includes(q) ||
        String(c.status || "").toLowerCase().includes(q);

      const matchesId = cellIdFilter === "All" || String(c.id) === String(cellIdFilter);
      const matchesBuilding =
        buildingFilter === "All" || cellBuilding === buildingFilter;
      const matchesBlock =
        blockFilter === "All" || cellBlock === blockFilter;
      const matchesClass =
        classFilter === "All" ||
        (classFilter === "High"
          ? c.classification === "High" || c.classification === "Maximum"
          : c.classification === classFilter);
      const matchesGender =
        genderFilter === "All" || c.gender === genderFilter;
      const matchesStatus = statusFilter === "All" || c.status === statusFilter;

      const ratio = c.capacity > 0 ? occ / c.capacity : 0;
      const matchesOccupancy =
        occupancyFilter === "All" ||
        (occupancyFilter === "FreeSpace" &&
          c.status !== "Maintenance" &&
          occ < c.capacity) ||
        (occupancyFilter === "NearlyFull" &&
          c.status !== "Maintenance" &&
          ratio >= 0.75 &&
          occ < c.capacity) ||
        (occupancyFilter === "Full" && occ >= c.capacity) ||
        (occupancyFilter === "Empty" && occ === 0);

      return (
        matchesQuery &&
        matchesId &&
        matchesBuilding &&
        matchesBlock &&
        matchesClass &&
        matchesGender &&
        matchesStatus &&
        matchesOccupancy
      );
    });
  }, [
    cells,
    debouncedQuery,
    cellIdFilter,
    buildingFilter,
    blockFilter,
    classFilter,
    genderFilter,
    statusFilter,
    occupancyFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  useEffect(() => {
    if (typeof saved?.scrollY === "number") {
      requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
    }
  }, [saved]);

  useEffect(() => {
    try {
      const prev = readSavedState() || {};
      sessionStorage.setItem(
        CELL_STATE_KEY,
        JSON.stringify({
          ...prev,
          query,
          cellIdFilter,
          buildingFilter,
          blockFilter,
          classFilter,
          genderFilter,
          statusFilter,
          occupancyFilter,
          page: currentPage,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [
    query,
    cellIdFilter,
    buildingFilter,
    blockFilter,
    classFilter,
    genderFilter,
    statusFilter,
    occupancyFilter,
    currentPage,
  ]);

  function rememberScrollBeforeNavigate() {
    try {
      const prev = readSavedState() || {};
      sessionStorage.setItem(
        CELL_STATE_KEY,
        JSON.stringify({
          ...prev,
          query,
          cellIdFilter,
          buildingFilter,
          blockFilter,
          classFilter,
          genderFilter,
          statusFilter,
          occupancyFilter,
          page: currentPage,
          scrollY: window.scrollY,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  const regularCells = cells.filter((c) => !c.isTempHolding);
  const totalCapacity = regularCells.reduce((s, c) => s + c.capacity, 0);
  const totalOccupied = regularCells.reduce(
    (s, c) => s + (Array.isArray(c.occupants) ? c.occupants.length : 0),
    0
  );
  const maintCount = regularCells.filter((c) => c.status === "Maintenance").length;

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Cell Management</h1>
          <p>
            Monitor cell fill capacity, manage buildings and blocks, and schedule maintenance ({cells.length} total).
          </p>
        </div>

        <div className="e-head-actions">
          <Link
            to="/employee/cells/occupancy"
            className="e-btn e-btn-outline"
            onClick={rememberScrollBeforeNavigate}
          >
            <PieChart size={16} />
            Occupancy Report
          </Link>
        </div>
      </div>

      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search cell ID, cell name, building, block, classification, or status..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <button
          type="button"
          className="e-btn e-btn-outline"
          onClick={() => setShowStatsModal(true)}
          title="View cell trends & activity summary"
        >
          <BarChart2 size={17} />
          Cell Trends
        </button>

        <Link
          to="/employee/cells/new"
          className="e-btn e-btn-primary"
          onClick={rememberScrollBeforeNavigate}
        >
          <Plus size={18} />
          Add New Cell
        </Link>
      </div>

      <div className="e-toolbar">
        <select
          className="e-select"
          aria-label="Filter by Cell ID"
          value={cellIdFilter}
          onChange={(e) => {
            setCellIdFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Cell IDs</option>
          {cells.map((c) => (
            <option key={c.id} value={c.id}>
              {c.displayId || c.id}
            </option>
          ))}
        </select>

        <select
          className="e-select"
          aria-label="Filter by Building"
          value={buildingFilter}
          onChange={(e) => {
            setBuildingFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Buildings</option>
          {buildingOptions.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          className="e-select"
          aria-label="Filter by Block"
          value={blockFilter}
          onChange={(e) => {
            setBlockFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Blocks</option>
          {blockOptions.map((bl) => (
            <option key={bl} value={bl}>
              {bl}
            </option>
          ))}
        </select>

        <select
          className="e-select"
          aria-label="Filter by Classification"
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Classifications</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by Gender"
          value={genderFilter}
          onChange={(e) => {
            setGenderFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">For Female</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Statuses</option>
          <option value="Available">Available</option>
          <option value="Full">Full</option>
          <option value="Maintenance">Maintenance</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by Occupancy Fill"
          value={occupancyFilter}
          onChange={(e) => {
            setOccupancyFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Occupancy Levels</option>
          <option value="FreeSpace">Has Free Space</option>
          <option value="NearlyFull">Nearly Full (75%+)</option>
          <option value="Full">Full</option>
          <option value="Empty">Empty (0 Occupants)</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Fill</th>
              <th>Cell ID</th>
              <th>Cell Name</th>
              <th>Current Occupancy</th>
              <th>Max Occupancy</th>
              <th>Block</th>
              <th>Building</th>
              <th>Classification</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && cells.length === 0 ? (
              <TableSkeleton rows={8} cols={10} />
            ) : error && cells.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: "center", padding: "32px", color: "#B3261E" }}>
                  {error}
                </td>
              </tr>
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: "center", padding: "32px" }}>
                  No cells match your current search or filters.
                </td>
              </tr>
            ) : (
              paginated.map((c) => {
                const occCount = Array.isArray(c.occupants) ? c.occupants.length : 0;
                const pct =
                  c.capacity > 0
                    ? Math.min(100, Math.round((occCount / c.capacity) * 100))
                    : 0;
                return (
                  <tr key={c.id}>
                    <td>
                      <div
                        className={getTankClass(c)}
                        title={`${occCount} of ${c.capacity} (${pct}%)`}
                      >
                        <div
                          className="e-cell-liquid"
                          style={{ height: `${c.status === "Maintenance" ? 100 : pct}%` }}
                        />
                        <span className="e-cell-tank-label">
                          {c.status === "Maintenance" ? (
                            <Wrench size={16} />
                          ) : (
                            `${occCount}/${c.capacity}`
                          )}
                        </span>
                      </div>
                    </td>
                    <td style={{ fontWeight: 600 }}>{c.displayId || c.id}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 500 }}>{c.name}</span>
                        {renderCellGenderBadge(c.gender)}
                      </div>
                      {c.isSingleCell && (
                        <span className="e-soft" style={{ fontSize: "12px" }}>
                          Single Cell
                        </span>
                      )}
                    </td>
                    <td>
                      <strong>{occCount}</strong> prisoner(s)
                    </td>
                    <td>
                      <div>
                        <strong>{c.capacity}</strong>
                      </div>
                      <div className="e-soft" style={{ fontSize: "11px" }}>
                        {pct}% filled
                      </div>
                    </td>
                    <td>{c.block || <span className="e-soft">—</span>}</td>
                    <td>{c.building || STARTER_BUILDING}</td>
                    <td>
                      <span className={classBadgeClass(c.classification)}>
                        {c.classification}
                      </span>
                    </td>
                    <td>
                      <span className={statusBadgeClass(c.status)}>{c.status}</span>
                    </td>
                    <td>
                      <div className="e-row-actions">
                        <button
                          type="button"
                          className="e-action-icon e-action-btn"
                          aria-label={`Quick view ${c.name}`}
                          onClick={() => setQuickCellId(c.id)}
                        >
                          <Eye size={16} /> View
                        </button>
                        <Link
                          to={`/employee/cells/${c.id}/edit`}
                          className="e-action-icon e-action-btn"
                          aria-label={`Edit ${c.name}`}
                          onClick={rememberScrollBeforeNavigate}
                        >
                          <Pencil size={16} /> Edit
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="e-pagination">
        <span>
          Showing {filtered.length === 0 ? 0 : startIndex + 1}–
          {Math.min(startIndex + PAGE_SIZE, filtered.length)} of {filtered.length} cells
        </span>
        <div className="e-page-btns">
          <button
            type="button"
            className="e-btn e-btn-outline"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <button
            type="button"
            className="e-btn e-btn-outline"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      </div>

      {quickCell && (
        <div className="e-modal-backdrop" onClick={() => setQuickCellId(null)}>
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Quick Cell Preview"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>{quickCell.name}</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Cell ID: <strong>{quickCell.displayId || quickCell.id}</strong> •{" "}
                  {quickCell.building || STARTER_BUILDING}
                  {quickCell.block ? ` / ${quickCell.block}` : ""}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setQuickCellId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "18px",
                padding: "16px",
                borderRadius: "12px",
                background: "var(--e-surface)",
                marginBottom: "16px",
              }}
            >
              <div className={`${getTankClass(quickCell)} is-lg`}>
                <div
                  className="e-cell-liquid"
                  style={{
                    height: `${
                      quickCell.status === "Maintenance"
                        ? 100
                        : quickCell.capacity > 0
                        ? Math.round(
                            ((Array.isArray(quickCell.occupants)
                              ? quickCell.occupants.length
                              : 0) /
                              quickCell.capacity) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                />
                <span className="e-cell-tank-label">
                  {quickCell.status === "Maintenance"
                    ? "MAINT"
                    : `${
                        Array.isArray(quickCell.occupants)
                          ? quickCell.occupants.length
                          : 0
                      }/${quickCell.capacity}`}
                </span>
              </div>

              <div style={{ flex: 1 }}>
                <div style={{ marginBottom: "6px", display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <span className={statusBadgeClass(quickCell.status)}>
                    {quickCell.status}
                  </span>
                  <span className={classBadgeClass(quickCell.classification)}>
                    {quickCell.classification} Security
                  </span>
                  {renderCellGenderBadge(quickCell.gender)}
                </div>
                <div style={{ fontSize: "14px" }}>
                  <strong>
                    {Array.isArray(quickCell.occupants) ? quickCell.occupants.length : 0}
                  </strong>{" "}
                  of <strong>{quickCell.capacity}</strong> beds occupied (
                  {quickCell.capacity > 0
                    ? Math.round(
                        ((Array.isArray(quickCell.occupants)
                          ? quickCell.occupants.length
                          : 0) /
                          quickCell.capacity) *
                          100
                      )
                    : 0}
                  % •{" "}
                  {Math.max(
                    0,
                    quickCell.capacity -
                      (Array.isArray(quickCell.occupants)
                        ? quickCell.occupants.length
                        : 0)
                  )}{" "}
                  available)
                </div>
                {quickCell.maintenanceStart && (
                  <div className="e-soft" style={{ marginTop: "4px" }}>
                    Maintenance: {quickCell.maintenanceStart}
                    {quickCell.maintenanceEnd ? ` -> ${quickCell.maintenanceEnd}` : ""}
                  </div>
                )}
              </div>
            </div>

            <div style={{ marginBottom: "18px" }}>
              <strong style={{ fontSize: "13px" }}>Current Occupants:</strong>
              {!Array.isArray(quickCell.occupants) || quickCell.occupants.length === 0 ? (
                <p className="e-soft" style={{ margin: "6px 0 0" }}>
                  No prisoners currently inside this cell.
                </p>
              ) : (
                <ul className="e-list" style={{ marginTop: "6px" }}>
                  {quickCell.occupants.map((pid) => {
                    const p = prisoners.find((item) => Number(item.id) === Number(pid));
                    return (
                      <li key={pid} className="e-row" style={{ padding: "8px 10px" }}>
                        <span>
                          <strong>{p?.displayId || pid}</strong> —{" "}
                          {p ? `${p.firstName} ${p.lastName}` : "Inmate"}
                        </span>
                        <span className="e-soft">{p?.classification}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="e-head-actions">
              <Link
                to={`/employee/cells/${quickCell.id}`}
                className="e-btn e-btn-primary"
                onClick={() => {
                  rememberScrollBeforeNavigate();
                  setQuickCellId(null);
                }}
              >
                Open Full Cell Details <ArrowUpRight size={16} />
              </Link>
              <Link
                to={`/employee/cells/${quickCell.id}/edit`}
                className="e-btn e-btn-outline"
                onClick={() => {
                  rememberScrollBeforeNavigate();
                  setQuickCellId(null);
                }}
              >
                Edit Cell
              </Link>
            </div>
          </div>
        </div>
      )}

      {showStatsModal && (
        <div
          className="e-modal-backdrop"
          onClick={() => setShowStatsModal(false)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cell Trends & Statistics"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>Cell Trends & Today's Summary</h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Live facility capacity breakdown and latest daily changes (resets daily)
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close statistics"
                onClick={() => setShowStatsModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="e-detail-grid" style={{ marginBottom: "16px" }}>
              <div className="e-card">
                <div className="e-stat-top">
                  <div className="e-stat-value" style={{ fontSize: "32px" }}>
                    <AnimatedNumber target={regularCells.length} />
                  </div>
                  <DeltaBadge value={dailyStats.cellsDelta} />
                </div>
                <div className="e-stat-label">Total Cells</div>
                <div className="e-stat-note">
                  {totalOccupied} / {totalCapacity} beds occupied
                </div>
              </div>

              <div className="e-card">
                <div className="e-stat-top">
                  <div className="e-stat-value" style={{ fontSize: "32px" }}>
                    <AnimatedNumber target={Math.max(0, totalCapacity - totalOccupied)} />
                  </div>
                  <DeltaBadge value={dailyStats.availableSpacesDelta} />
                </div>
                <div className="e-stat-label">Available Spaces</div>
                <div className="e-stat-note">Latest bed space change</div>
              </div>

              <div className="e-card">
                <div className="e-stat-top">
                  <div className="e-stat-value" style={{ fontSize: "32px" }}>
                    <AnimatedNumber target={maintCount} />
                  </div>
                  <DeltaBadge value={dailyStats.maintenanceTransfers} suffix="moved" />
                </div>
                <div className="e-stat-label">Under Maintenance</div>
                <div className="e-stat-note">Active maintenance units</div>
              </div>

              <div className="e-card">
                <div className="e-stat-top">
                  <div className="e-stat-value" style={{ fontSize: "32px" }}>
                    <AnimatedNumber target={dailyStats.cellsEdited} />
                  </div>
                </div>
                <div className="e-stat-label">Cells Edited Today</div>
                <div className="e-stat-note">Resets automatically each day</div>
              </div>
            </div>

            <div className="e-head-actions">
              <Link
                to="/employee/cells/occupancy"
                className="e-btn e-btn-primary"
                onClick={() => setShowStatsModal(false)}
              >
                View Full Occupancy Page <ArrowUpRight size={16} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-outline"
                onClick={() => setShowStatsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}