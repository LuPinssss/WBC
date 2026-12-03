import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  DataTable,
  DetailsModal,
  FilterDropdown,
  Pagination,
  SearchBar,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";
import { formatAuditDescription } from "../../utils/formatAuditDescription";

export default function AuditLogs({ subView = "system-audit", globalSearch = "", refreshSignal }) {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    pageSize: 20,
    totalRecords: 0,
    totalPages: 1,
  });
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("All");
  const [dateFilter, setDateFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
  const [selectedLog, setSelectedLog] = useState(null);

  const loadData = useCallback(async (page = 1, pageSize = 20, sort = "newest") => {
    setLoading(true);
    setError("");
    try {
      const [logsRes, usersRes] = await Promise.allSettled([
        wbcApi.auditLogs.getAll(page, pageSize, sort),
        wbcApi.users.getAll(),
      ]);

      if (logsRes.status === "rejected") throw logsRes.reason;

      const payload = logsRes.value;
      setLogs(unwrapList(payload));
      if (payload?.pagination) {
        setPagination(payload.pagination);
      }
      if (usersRes.status === "fulfilled") {
        setUsers(unwrapList(usersRes.value));
      }
    } catch (err) {
      setError(err.message || "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(pagination.currentPage, pagination.pageSize, sortOrder);
  }, [loadData, pagination.currentPage, pagination.pageSize, sortOrder, refreshSignal]);

  const distinctActions = useMemo(() => {
    const set = new Set(logs.map((l) => l.action).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [logs]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (actionFilter !== "All" && l.action !== actionFilter) return false;
      if (dateFilter && l.createdAt && !String(l.createdAt).startsWith(dateFilter)) return false;
      if (effectiveSearch) {
        const actor = l.userName || l.user?.fullName || l.user?.email || "";
        const formatted = formatAuditDescription(l.description, l.action, l.entityName);
        const hay = `${l.auditLogID ?? ""} ${actor} ${l.action || ""} ${l.entityName || ""} ${formatted}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, dateFilter, effectiveSearch]);

  const securityMetrics = useMemo(() => {
    const locked = users.filter((u) => u.lockoutEnd && new Date(u.lockoutEnd).getTime() > Date.now());
    const withFailures = users.filter((u) => Number(u.failedLoginAttempts ?? u.accessFailedCount ?? 0) > 0);
    const deactivated = users.filter((u) => u.isActive === false);
    return { locked, withFailures, deactivated };
  }, [users]);

  return (
    <div className="sa-stack">
      {/* Security Monitoring Section */}
      {subView === "system-security" && (
        <div className="sa-card">
          <div className="sa-card-header">
            <div>
              <h3>Security & Account Lockout Monitoring</h3>
              <p className="sa-card-sub">
                Tracks account lockouts (5 failed attempts / 15-min lockout) and deactivated accounts from UsersController.
              </p>
            </div>
            <ShieldCheck size={20} className="sa-text-primary" />
          </div>

          <div className="sa-mini-stats">
            <div>
              <span>Active Account Lockouts</span>
              <strong>{securityMetrics.locked.length}</strong>
            </div>
            <div>
              <span>Accounts with Failed Attempts</span>
              <strong>{securityMetrics.withFailures.length}</strong>
            </div>
            <div>
              <span>Deactivated Accounts</span>
              <strong>{securityMetrics.deactivated.length}</strong>
            </div>
            <div>
              <span>Login Rate Limit Policy</span>
              <strong>5 req / min / IP (HTTP 429)</strong>
            </div>
          </div>

          <DataTable
            loading={loading}
            rows={[...securityMetrics.locked, ...securityMetrics.withFailures.filter((u) => !securityMetrics.locked.includes(u))]}
            keyField={(u, i) => u.userID ?? u.userId ?? i}
            emptyTitle="No locked accounts or recent failed login counters"
            emptyDescription="Failed login attempts and active 15-minute lockouts appear here when triggered."
            columns={[
              { key: "userID", header: "User ID", render: (u) => `#${u.userID ?? u.userId}` },
              {
                key: "email",
                header: "Account",
                render: (u) => <strong>{u.fullName || u.email}</strong>,
              },
              {
                key: "failed",
                header: "Failed Attempts",
                render: (u) => `${u.failedLoginAttempts ?? u.accessFailedCount ?? 0} / 5`,
              },
              {
                key: "lockoutEnd",
                header: "Lockout Expiration",
                render: (u) =>
                  u.lockoutEnd ? new Date(u.lockoutEnd).toLocaleString() : "Not locked",
              },
              {
                key: "status",
                header: "Account Status",
                render: (u) => <StatusBadge status={u.isActive === false ? "Inactive" : "Active"} />,
              },
            ]}
          />
        </div>
      )}

      {/* Read-Only Audit Logs Table */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Immutable System Audit Trail (Read-Only)</h3>
            <p className="sa-card-sub">
              Server-recorded accountability log from <code>AuditLogsController</code>. Records cannot be modified or deleted.
            </p>
          </div>
          <span className="sa-encrypted-pill">
            <Lock size={12} /> Read-Only Ledger
          </span>
        </div>

        <div className="sa-toolbar">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search by user, action, entity, or description..."
          />
          <div className="sa-toolbar-filters">
            <FilterDropdown
              label="Action"
              value={actionFilter}
              onChange={setActionFilter}
              options={distinctActions}
            />
            <FilterDropdown
              label="Sort"
              value={sortOrder}
              onChange={(val) => {
                setSortOrder(val);
                setPagination((prev) => ({ ...prev, currentPage: 1 }));
              }}
              options={[
                { value: "newest", label: "Newest First" },
                { value: "oldest", label: "Oldest First" },
              ]}
            />
            <label className="sa-filter-group">
              <span>Date</span>
              <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
            </label>
          </div>
        </div>

        <DataTable
          loading={loading}
          error={error}
          onRetry={() => loadData(pagination.currentPage, pagination.pageSize, sortOrder)}
          rows={filteredLogs}
          keyField={(l, i) => l.auditLogID ?? l.auditLogId ?? i}
          emptyTitle="No audit log entries match your filter"
          columns={[
            {
              key: "auditLogID",
              header: "Log ID",
              render: (l) => <span className="sa-mono">#{l.auditLogID ?? l.auditLogId}</span>,
            },
            {
              key: "createdAt",
              header: "Timestamp",
              render: (l) => (l.createdAt ? new Date(l.createdAt).toLocaleString() : "—"),
            },
            {
              key: "user",
              header: "Actor",
              render: (l) =>
                l.userName || l.user?.fullName || l.user?.email || (l.userID ? `User #${l.userID}` : "System"),
            },
            {
              key: "action",
              header: "Action",
              render: (l) => <StatusBadge status={l.action || "EVENT"} />,
            },
            {
              key: "entity",
              header: "Affected Record",
              render: (l) => `${l.entityName || "—"} ${l.entityID ? `#${l.entityID}` : ""}`,
            },
            {
              key: "description",
              header: "Description",
              render: (l) => formatAuditDescription(l.description, l.action, l.entityName),
            },
            {
              key: "details",
              header: "Inspect",
              render: (l) => (
                <button
                  type="button"
                  className="sa-btn sa-btn-ghost"
                  onClick={() => setSelectedLog(l)}
                >
                  Details
                </button>
              ),
            },
          ]}
        />

        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalRecords={pagination.totalRecords}
          pageSize={pagination.pageSize}
          onPageChange={(p) => setPagination((prev) => ({ ...prev, currentPage: p }))}
          onPageSizeChange={(sz) => setPagination({ currentPage: 1, pageSize: sz, totalRecords: pagination.totalRecords, totalPages: 1 })}
        />
      </div>

      {/* Audit Entry Details Modal */}
      <DetailsModal
        open={!!selectedLog}
        wide
        title={`Audit Log #${selectedLog?.auditLogID ?? selectedLog?.auditLogId ?? ""}`}
        subtitle={selectedLog?.createdAt ? new Date(selectedLog.createdAt).toLocaleString() : ""}
        onClose={() => setSelectedLog(null)}
        footer={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedLog(null)}>
            Close
          </button>
        }
      >
        {selectedLog && (
          <div className="sa-stack">
            <div className="sa-detail-grid">
              <div>
                <span>Log ID</span>
                <strong>#{selectedLog.auditLogID ?? selectedLog.auditLogId}</strong>
              </div>
              <div>
                <span>Action</span>
                <StatusBadge status={selectedLog.action} />
              </div>
              <div>
                <span>Actor</span>
                <strong>
                  {selectedLog.userName || selectedLog.user?.fullName || `User #${selectedLog.userID ?? "System"}`}
                </strong>
              </div>
              <div>
                <span>Affected Entity</span>
                <strong>
                  {selectedLog.entityName || "—"} {selectedLog.entityID ? `#${selectedLog.entityID}` : ""}
                </strong>
              </div>
            </div>
            <div>
              <h4>Description</h4>
              <p>{formatAuditDescription(selectedLog.description, selectedLog.action, selectedLog.entityName)}</p>
            </div>
            {(selectedLog.oldValues || selectedLog.previousValues) && (
              <div>
                <h4>Previous Values</h4>
                <p>{formatAuditDescription(selectedLog.oldValues || selectedLog.previousValues, selectedLog.action, selectedLog.entityName)}</p>
              </div>
            )}
            {(selectedLog.newValues || selectedLog.updatedValues) && (
              <div>
                <h4>Updated Values</h4>
                <p>{formatAuditDescription(selectedLog.newValues || selectedLog.updatedValues, selectedLog.action, selectedLog.entityName)}</p>
              </div>
            )}
          </div>
        )}
      </DetailsModal>
    </div>
  );
}