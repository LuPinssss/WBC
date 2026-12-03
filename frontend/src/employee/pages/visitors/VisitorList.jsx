import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, Eye, Pencil, UserX, RefreshCw } from "lucide-react";
import { useVisitors } from "../../data/VisitorContext";
import { TableSkeleton } from "../../components/Skeleton";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import ProfileUpdateApprovalsPanel from "../../../components/visitors/ProfileUpdateApprovalsPanel";

const PAGE_SIZE = 10;

function verificationBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "verified" || s === "approved") return "e-badge e-badge-success";
  if (s === "rejected" || s === "failed") return "e-badge e-badge-danger";
  return "e-badge-warn";
}

export default function VisitorList() {
  const {
    visitors,
    appointments,
    pendingProfileUpdates,
    loading,
    error,
    isAdminOrSuperAdmin,
    refreshVisitors,
    deactivateVisitorAccount,
  } = useVisitors();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "approvals" ? "approvals" : "directory";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [approvalRefreshSignal, setApprovalRefreshSignal] = useState(0);

  useEffect(() => {
    if (searchParams.get("tab") === "approvals") {
      setActiveTab("approvals");
    }
  }, [searchParams]);

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 180);
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return visitors.filter((v) => {
      const matchesQuery =
        !q ||
        String(v.visitorID).includes(q) ||
        v.fullName.toLowerCase().includes(q) ||
        String(v.contactNumber || "").toLowerCase().includes(q) ||
        String(v.relationshipToPrisoner || "").toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "All" ||
        String(v.verificationStatus).toLowerCase() === statusFilter.toLowerCase();
      return matchesQuery && matchesStatus;
    });
  }, [visitors, debouncedQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  async function handleDeactivate(visitor) {
    setActionMsg("");
    setActionErr("");
    const ok = window.confirm(
      `Deactivate account for ${visitor.fullName} (Visitor #${visitor.visitorID})?`
    );
    if (!ok) return;
    const res = await deactivateVisitorAccount(visitor.visitorID);
    if (res.ok) {
      setActionMsg(`Deactivated account for ${visitor.fullName}.`);
    } else {
      setActionErr(res.error);
    }
  }

  return (
    <div className="e-page">
      <div className="e-head-row">
        <div>
          <h1>Visitor Management</h1>
          <p>
            View visitor records, contact info, and appointment access ({visitors.length} total).
          </p>
        </div>
        <div className="e-head-actions">
          <button
            type="button"
            className="e-btn e-btn-outline"
            onClick={() => {
              refreshVisitors();
              setApprovalRefreshSignal((s) => s + 1);
            }}
          >
            <RefreshCw size={16} />
            <span>Refresh list</span>
          </button>
        </div>
      </div>

      <div className="e-tabs" role="tablist" aria-label="Visitor sections" style={{ marginBottom: 14 }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "directory"}
          className={`e-tab-btn ${activeTab === "directory" ? "is-active" : ""}`}
          onClick={() => {
            setActiveTab("directory");
            setSearchParams({});
          }}
        >
          Visitor Directory ({visitors.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "approvals"}
          className={`e-tab-btn ${activeTab === "approvals" ? "is-active" : ""}`}
          onClick={() => {
            setActiveTab("approvals");
            setSearchParams({ tab: "approvals" });
          }}
        >
          Profile Update Approvals
          {pendingProfileUpdates.length > 0 ? ` (${pendingProfileUpdates.length})` : ""}
        </button>
      </div>

      {activeTab === "approvals" ? (
        <ProfileUpdateApprovalsPanel
          variant="employee"
          refreshSignal={approvalRefreshSignal}
          onDataChanged={refreshVisitors}
        />
      ) : (
        <>

      {actionMsg && (
        <div className="e-alert-box" style={{ marginBottom: 14 }}>
          {actionMsg}
        </div>
      )}
      {(error || actionErr) && (
        <div className="e-alert-box is-danger" style={{ marginBottom: 14 }}>
          {error || actionErr}
        </div>
      )}

      <div className="e-toolbar">
        <div
          className="e-search-box"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 12px",
            border: "1px solid var(--e-border)",
            borderRadius: 10,
            background: "var(--e-surface)",
          }}
        >
          <Search size={17} style={{ flexShrink: 0, opacity: 0.65 }} aria-hidden="true" />
          <input
            type="text"
            className="e-input"
            style={{
              border: "none",
              background: "transparent",
              padding: "9px 0",
              width: "100%",
              outline: "none",
            }}
            placeholder="Search by Visitor ID, name, contact number, or relationship..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="e-select"
          aria-label="Filter by verification status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="All">All Verification Statuses</option>
          <option value="Verified">Verified</option>
          <option value="Pending">Pending</option>
          <option value="Rejected">Rejected</option>
        </select>
      </div>

      <div className="e-table-wrap">
        <table className="e-table">
          <thead>
            <tr>
              <th>Visitor ID</th>
              <th>Name</th>
              <th>Contact Info</th>
              <th>Verification Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && visitors.length === 0 ? (
              <TableSkeleton rows={8} cols={5} />
            ) : paginated.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", padding: 32 }}>
                  No visitor records match your search or filter.
                </td>
              </tr>
            ) : (
              paginated.map((v) => {
                const visitCount = appointments.filter(
                  (a) => Number(a.visitorID) === Number(v.visitorID)
                ).length;
                return (
                  <tr key={v.visitorID}>
                    <td style={{ fontWeight: 600 }}>#{v.visitorID}</td>
                    <td>
                      <Link
                        to={`/employee/visitors/${v.visitorID}`}
                        style={{ fontWeight: 600, color: "inherit" }}
                      >
                        {v.fullName}
                      </Link>
                      <div className="e-soft">
                        {v.relationshipToPrisoner || "No relationship"} • {visitCount} visit(s)
                      </div>
                    </td>
                    <td>{v.contactNumber || "—"}</td>
                    <td>
                      <span className={verificationBadgeClass(v.verificationStatus)}>
                        {v.verificationStatus}
                      </span>
                      <div className="e-soft">
                        {v.canBookAppointments
                          ? "Permitted: prisoner list & appointments"
                          : "Restricted until Verified"}
                      </div>
                    </td>
                    <td>
                      <div className="e-row-actions">
                        <Link
                          to={`/employee/visitors/${v.visitorID}`}
                          className="e-action-icon e-action-btn"
                          aria-label={`View details for ${v.fullName}`}
                        >
                          <Eye size={14} />
                          <span>View</span>
                        </Link>
                        <Link
                          to={`/employee/visitors/${v.visitorID}/edit`}
                          className="e-action-icon e-action-btn"
                          aria-label={`Edit ${v.fullName}`}
                        >
                          <Pencil size={14} />
                          <span>Edit</span>
                        </Link>
                        {isAdminOrSuperAdmin && (
                          <button
                            type="button"
                            className="e-action-icon e-action-btn is-delete"
                            aria-label={`Deactivate ${v.fullName}`}
                            onClick={() => handleDeactivate(v)}
                          >
                            <UserX size={14} />
                            <span>Deactivate</span>
                          </button>
                        )}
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
          {Math.min(startIndex + PAGE_SIZE, filtered.length)} of {filtered.length} visitors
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
        </>
      )}
    </div>
  );
}