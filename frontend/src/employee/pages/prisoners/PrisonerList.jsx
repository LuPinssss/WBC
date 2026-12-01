import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  RotateCcw,
  ShieldAlert,
  ArrowUpDown,
} from "lucide-react";
import { usePrisoners } from "../../data/PrisonerContext";
import { CASE_OFFENSES } from "../../data/samplePrisoners";
import { TableSkeleton } from "../../components/Skeleton";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";

const PAGE_SIZE = 8;
const LIST_STATE_KEY = "wbc_prisoner_list_state";
const STATUS_OPTIONS = ["Active", "Inactive", "Isolation", "Medical"];

function readSavedState() {
  try {
    const raw = sessionStorage.getItem(LIST_STATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function statusBadgeClass(status) {
  if (status === "Active") return "e-badge e-badge-success";
  if (status === "Isolation") return "e-badge e-badge-danger";
  if (status === "Medical") return "e-badge-warn";
  return "e-badge e-badge-neutral";
}

function classBadgeClass(level) {
  if (level === "Maximum" || level === "High") return "e-badge e-badge-danger";
  if (level === "Medium") return "e-badge e-badge-info";
  return "e-badge e-badge-neutral";
}

export default function PrisonerList() {
  const { prisoners, loading, error, deletePrisoner, resetAllDemoData } = usePrisoners();
  const saved = useMemo(() => readSavedState(), []);

  const [query, setQuery] = useState(saved?.query ?? "");
  const debouncedQuery = useDebouncedValue(query, 180);
  const [caseFilter, setCaseFilter] = useState(saved?.caseFilter ?? "All");
  const [statusFilter, setStatusFilter] = useState(saved?.statusFilter ?? "All");
  const [classFilter, setClassFilter] = useState(saved?.classFilter ?? "All");
  const [cellFilter, setCellFilter] = useState(saved?.cellFilter ?? "All");
  const [sortOrder, setSortOrder] = useState(saved?.sortOrder ?? "oldest");
  const [page, setPage] = useState(saved?.page ?? 1);

  const offenseOptions = useMemo(() => {
    const set = new Set(CASE_OFFENSES);
    prisoners.forEach((p) => {
      if (p.offense && p.offense !== "—") set.add(p.offense);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [prisoners]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const list = prisoners.filter((p) => {
      const code = String(p.displayId || p.id || "").toLowerCase();
      const fullName = `${p.firstName} ${p.lastName}`.toLowerCase();
      const matchesQuery =
        !q ||
        fullName.includes(q) ||
        code.includes(q) ||
        (p.caseNumber || "").toLowerCase().includes(q) ||
        (p.offense || "").toLowerCase().includes(q);
      const matchesCase = caseFilter === "All" || p.offense === caseFilter;
      const matchesStatus = statusFilter === "All" || p.status === statusFilter;
      const matchesClass =
        classFilter === "All" ||
        p.classification === classFilter ||
        (classFilter === "Maximum" && p.classification === "High");
      const matchesCell =
        cellFilter === "All" ||
        (cellFilter === "Assigned" && Boolean(p.currentCell)) ||
        (cellFilter === "Unassigned" && !p.currentCell);

      return (
        matchesQuery &&
        matchesCase &&
        matchesStatus &&
        matchesClass &&
        matchesCell
      );
    });

    return [...list].sort((a, b) => {
      const timeA = a.admissionDate
        ? new Date(`${String(a.admissionDate).slice(0, 10)}T00:00:00`).getTime()
        : 0;
      const timeB = b.admissionDate
        ? new Date(`${String(b.admissionDate).slice(0, 10)}T00:00:00`).getTime()
        : 0;
      if (timeA !== timeB) {
        return sortOrder === "oldest" ? timeA - timeB : timeB - timeA;
      }
      return sortOrder === "oldest"
        ? Number(a.prisonerID || 0) - Number(b.prisonerID || 0)
        : Number(b.prisonerID || 0) - Number(a.prisonerID || 0);
    });
  }, [
    prisoners,
    debouncedQuery,
    caseFilter,
    statusFilter,
    classFilter,
    cellFilter,
    sortOrder,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  useEffect(() => {
    if (typeof saved?.scrollY === "number") {
      requestAnimationFrame(() => {
        window.scrollTo(0, saved.scrollY);
      });
    }
  }, [saved]);

  useEffect(() => {
    try {
      const prev = readSavedState() || {};
      sessionStorage.setItem(
        LIST_STATE_KEY,
        JSON.stringify({
          ...prev,
          query,
          caseFilter,
          statusFilter,
          classFilter,
          cellFilter,
          sortOrder,
          page: currentPage,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [
    query,
    caseFilter,
    statusFilter,
    classFilter,
    cellFilter,
    sortOrder,
    currentPage,
  ]);

  function rememberScrollBeforeNavigate() {
    try {
      const prev = readSavedState() || {};
      sessionStorage.setItem(
        LIST_STATE_KEY,
        JSON.stringify({
          ...prev,
          query,
          caseFilter,
          statusFilter,
          classFilter,
          cellFilter,
          sortOrder,
          page: currentPage,
          scrollY: window.scrollY,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  async function handleDelete(prisoner) {
    const label = prisoner.displayId || prisoner.id;
    const ok = window.confirm(
      `Remove ${prisoner.firstName} ${prisoner.lastName} (${label})? Use Edit -> Inactive if marking an inmate inactive.`
    );
    if (!ok) return;
    const result = await deletePrisoner(prisoner.id);
    if (result && !result.ok) {
      window.alert(result.error);
    }
  }

  function handleReset() {
    resetAllDemoData();
    setQuery("");
    setCaseFilter("All");
    setStatusFilter("All");
    setClassFilter("All");
    setCellFilter("All");
    setSortOrder("oldest");
    setPage(1);
    sessionStorage.removeItem(LIST_STATE_KEY);
  }

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Prisoner Management</h1>
          <p>
            Search, filter, admit, and inspect inmate custody records (
            {prisoners.length} total).
          </p>
        </div>

        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() => {
              setSortOrder((prev) => (prev === "oldest" ? "newest" : "oldest"));
              setPage(1);
            }}
            title="Sort by admission date: Oldest to Newest or Newest to Oldest"
          >
            <ArrowUpDown size={16} />
            {sortOrder === "oldest"
              ? "Order: Oldest Admitted"
              : "Order: Newest Admitted"}
          </button>
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={handleReset}
            title="Refresh records from backend"
          >
            <RotateCcw size={16} />
            Refresh Data
          </button>
          <Link
            to="/employee/prisoners/new"
            className="e-btn e-btn-primary"
            onClick={rememberScrollBeforeNavigate}
          >
            <Plus size={18} />
            Add Prisoner
          </Link>
        </div>
      </div>

      <div className="e-toolbar">
        <div className="e-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            placeholder="Search name, Prisoner ID, case #, or offense..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter by offense"
          value={caseFilter}
          onChange={(e) => {
            setCaseFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Offenses</option>
          {offenseOptions.map((off) => (
            <option key={off} value={off}>
              {off}
            </option>
          ))}
        </select>

        <select
          className="e-select"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          className="e-select"
          aria-label="Filter by classification"
          value={classFilter}
          onChange={(e) => {
            setClassFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Classifications</option>
          <option value="Maximum">Maximum / High</option>
          <option value="Medium">Medium</option>
          <option value="Minimum">Minimum</option>
        </select>

        <select
          className="e-select"
          aria-label="Filter by cell assignment"
          value={cellFilter}
          onChange={(e) => {
            setCellFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Cell States</option>
          <option value="Assigned">Assigned to Cell</option>
          <option value="Unassigned">Unassigned</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Prisoner ID</th>
              <th>Name</th>
              <th>Offense</th>
              <th>Classification</th>
              <th>Status</th>
              <th>Current Cell</th>
              <th>Admission Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && prisoners.length === 0 ? (
              <TableSkeleton rows={8} cols={8} />
            ) : error && prisoners.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: "32px", color: "#B3261E" }}>
                  {error}
                </td>
              </tr>
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: "32px" }}>
                  No prisoner records match your current search or filters.
                </td>
              </tr>
            ) : (
              paginated.map((p) => {
                const initials = `${p.firstName[0] || ""}${p.lastName[0] || ""}`;
                const displayCode = p.displayId || p.id;
                return (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{displayCode}</td>
                    <td>
                      <div className="e-person-cell">
                        <span className="e-mini-avatar" aria-hidden="true">
                          {initials}
                        </span>
                        <div>
                          <div style={{ fontWeight: 500 }}>
                            {p.firstName} {p.lastName}
                          </div>
                          {p.separationFlag && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "11px",
                                fontWeight: 600,
                                color: "#8A4300",
                              }}
                            >
                              <ShieldAlert size={12} />
                              Separation alert
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{p.offense || "—"}</td>
                    <td>
                      <span className={classBadgeClass(p.classification)}>
                        {p.classification}
                      </span>
                    </td>
                    <td>
                      <span className={statusBadgeClass(p.status)}>
                        {p.status}
                      </span>
                    </td>
                    <td>
                      {p.currentCell ? (
                        <strong>{p.currentCell}</strong>
                      ) : (
                        <span className="e-soft">Unassigned</span>
                      )}
                    </td>
                    <td>{formatDate(p.admissionDate)}</td>
                    <td>
                      <div className="e-row-actions">
                        <Link
                          to={`/employee/prisoners/${p.id}`}
                          className="e-action-icon e-action-btn"
                          aria-label={`View ${p.firstName} ${p.lastName}`}
                          onClick={rememberScrollBeforeNavigate}
                        >
                          <Eye size={16} /> View
                        </Link>
                        <Link
                          to={`/employee/prisoners/${p.id}/edit`}
                          className="e-action-icon e-action-btn"
                          aria-label={`Edit ${p.firstName} ${p.lastName}`}
                          onClick={rememberScrollBeforeNavigate}
                        >
                          <Pencil size={16} /> Edit
                        </Link>
                        <button
                          type="button"
                          className="e-action-icon e-action-btn is-delete"
                          aria-label={`Delete ${p.firstName} ${p.lastName}`}
                          onClick={() => handleDelete(p)}
                        >
                          <Trash2 size={16} /> Delete
                        </button>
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
          {Math.min(startIndex + PAGE_SIZE, filtered.length)} of{" "}
          {filtered.length} prisoners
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
    </div>
  );
}