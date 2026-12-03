import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  DoorOpen,
  ShieldAlert,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import {
  ChartCard,
  DashboardCard,
  DataTable,
  ErrorState,
  StatusBadge,
} from "../../components/superadmin/SuperAdminUI";
import { formatAuditDescription } from "../../utils/formatAuditDescription";
import { unwrapList, wbcApi } from "../../services/wbcApi";

export default function Dashboard({ subView = "dashboard-overview", onNavigate, refreshSignal }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState({
    prisoners: [],
    cells: [],
    assignments: [],
    visitors: [],
    appointments: [],
    restrictions: [],
    users: [],
    auditLogs: [],
    reports: {},
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        wbcApi.prisoners.getAll(),
        wbcApi.cells.getAll(),
        wbcApi.cellAssignments.getAll(),
        wbcApi.visitors.getAll(),
        wbcApi.visitAppointments.getAll(),
        wbcApi.separationRestrictions.getAll(),
        wbcApi.users.getAll(),
        wbcApi.auditLogs.getAll(1, 10),
        wbcApi.reports.prisonerClassification(),
        wbcApi.reports.visitationSummary(),
      ]);

      const getVal = (idx) => (results[idx].status === "fulfilled" ? results[idx].value : null);

      setData({
        prisoners: unwrapList(getVal(0)),
        cells: unwrapList(getVal(1)),
        assignments: unwrapList(getVal(2)),
        visitors: unwrapList(getVal(3)),
        appointments: unwrapList(getVal(4)),
        restrictions: unwrapList(getVal(5)),
        users: unwrapList(getVal(6)),
        auditLogs: unwrapList(getVal(7)),
        reports: {
          classification: getVal(8),
          visitation: getVal(9),
        },
      });

      const allFailed = results.slice(0, 7).every((r) => r.status === "rejected");
      if (allFailed) {
        setError(results[0].reason?.message || "Unable to connect to WBC backend endpoints.");
      }
    } catch (err) {
      setError(err.message || "Failed to load dashboard metrics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshSignal]);

  const metrics = useMemo(() => {
    const activePrisoners = data.prisoners.filter(
      (p) => String(p.status ?? p.prisonerStatus ?? "").toLowerCase() === "active"
    );

    // Compute occupancy strictly from active CellAssignments (ReleasedAt == null)
    const activeAssignments = data.assignments.filter((a) => !a.releasedAt && !a.ReleasedAt);
    const activeCountByCell = new Map();
    activeAssignments.forEach((a) => {
      const cid = a.cellID ?? a.cellId;
      activeCountByCell.set(cid, (activeCountByCell.get(cid) || 0) + 1);
    });

    let occupiedCells = 0;
    let availableCells = 0;
    let fullCells = 0;
    let partiallyOccupiedCells = 0;

    data.cells.forEach((c) => {
      const cid = c.cellID ?? c.cellId;
      const occ = activeCountByCell.get(cid) || 0;
      const cap = Number(c.capacity ?? 0);
      const status = String(c.status ?? "").toLowerCase();

      if (occ > 0) occupiedCells += 1;
      if (status === "available" && occ < cap) availableCells += 1;
      if (occ >= cap && cap > 0) fullCells += 1;
      else if (occ > 0 && occ < cap) partiallyOccupiedCells += 1;
    });

    const pendingVisits = data.appointments.filter(
      (v) => String(v.status ?? "").toLowerCase() === "pending"
    );

    const activeRestrictions = data.restrictions.filter(
      (r) => r.isActive === true || String(r.status ?? "").toLowerCase() === "active"
    );

    // Group prisoners by SecurityClassification
    const classMap = new Map();
    data.prisoners.forEach((p) => {
      const cls = p.securityClassification || "Unclassified";
      classMap.set(cls, (classMap.get(cls) || 0) + 1);
    });

    // Group assignments by month (from AssignedAt)
    const monthMap = new Map();
    data.assignments.forEach((a) => {
      const rawDate = a.assignedAt ?? a.AssignedAt;
      if (!rawDate) return;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      monthMap.set(key, (monthMap.get(key) || 0) + 1);
    });
    const monthlySeries = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8);

    // Visitation status breakdown
    const visitStatusCounts = { Pending: 0, Approved: 0, Rejected: 0, Cancelled: 0, Completed: 0 };
    data.appointments.forEach((v) => {
      const st = String(v.status || "Pending");
      const matched = Object.keys(visitStatusCounts).find(
        (k) => k.toLowerCase() === st.toLowerCase()
      );
      if (matched) visitStatusCounts[matched] += 1;
      else visitStatusCounts[st] = (visitStatusCounts[st] || 0) + 1;
    });

    return {
      totalPrisoners: data.prisoners.length,
      activePrisoners: activePrisoners.length,
      totalCells: data.cells.length,
      occupiedCells,
      availableCells,
      fullCells,
      partiallyOccupiedCells,
      emptyAvailableCells: Math.max(0, data.cells.length - fullCells - partiallyOccupiedCells),
      totalVisitors: data.visitors.length,
      pendingVisits: pendingVisits.length,
      activeRestrictions: activeRestrictions.length,
      totalUsers: data.users.length,
      activeAssignmentsCount: activeAssignments.length,
      releasedAssignmentsCount: data.assignments.length - activeAssignments.length,
      classifications: Array.from(classMap.entries()),
      monthlySeries,
      visitStatusCounts,
    };
  }, [data]);

  if (error) {
    return <ErrorState title="Dashboard Data Unavailable" message={error} onRetry={loadDashboard} />;
  }

  return (
    <div className="sa-stack">
      {/* 9 Summary Cards */}
      <section aria-label="Operational Summary Cards">
        <div className="sa-kpi-grid">
          <DashboardCard
            title="Total Prisoners"
            value={metrics.totalPrisoners.toLocaleString()}
            subtitle="All custodial records"
            icon={Users}
            accent="navy"
            loading={loading}
            onClick={() => onNavigate("prisoners-records")}
          />
          <DashboardCard
            title="Total Active Prisoners"
            value={metrics.activePrisoners.toLocaleString()}
            subtitle="Currently in custody"
            icon={CheckCircle2}
            accent="blue"
            loading={loading}
            onClick={() => onNavigate("prisoners-records")}
          />
          <DashboardCard
            title="Total Cells"
            value={metrics.totalCells.toLocaleString()}
            subtitle="Configured housing units"
            icon={Building2}
            accent="navy"
            loading={loading}
            onClick={() => onNavigate("cells-records")}
          />
          <DashboardCard
            title="Occupied Cells"
            value={metrics.occupiedCells.toLocaleString()}
            subtitle="Derived from active assignments"
            icon={AlertTriangle}
            accent="amber"
            loading={loading}
            onClick={() => onNavigate("cells-records")}
          />
          <DashboardCard
            title="Available Cells"
            value={metrics.availableCells.toLocaleString()}
            subtitle="Open capacity & active status"
            icon={DoorOpen}
            accent="green"
            loading={loading}
            onClick={() => onNavigate("cells-records")}
          />
          <DashboardCard
            title="Total Visitors"
            value={metrics.totalVisitors.toLocaleString()}
            subtitle="Registered visitor profiles"
            icon={UserCheck}
            accent="blue"
            loading={loading}
            onClick={() => onNavigate("visitors-records")}
          />
          <DashboardCard
            title="Pending Visit Appointments"
            value={metrics.pendingVisits.toLocaleString()}
            subtitle="Awaiting staff review"
            icon={CalendarClock}
            accent="amber"
            loading={loading}
            onClick={() => onNavigate("visitation-pending")}
          />
          <DashboardCard
            title="Active Separation Restrictions"
            value={metrics.activeRestrictions.toLocaleString()}
            subtitle="Enforced pair rules"
            icon={ShieldAlert}
            accent="red"
            loading={loading}
            onClick={() => onNavigate("separation-restrictions")}
          />
          <DashboardCard
            title="Total System Users"
            value={metrics.totalUsers.toLocaleString()}
            subtitle="Staff & visitor accounts"
            icon={UserCog}
            accent="navy"
            loading={loading}
            onClick={() => onNavigate("users-list")}
          />
        </div>
      </section>

      {/* 5 Required Analytical Charts */}
      {subView !== "dashboard-activity" && (
        <div className="sa-charts-grid">
          {/* Chart 1: Monthly Cell Assignment Trends */}
          <ChartCard
            title="1. Monthly Cell Assignment Trends"
            subtitle="Assignment events grouped by AssignedAt month (Warehouse view: vw_monthlyassignmenttrends)"
            badge="Event Grain"
          >
            {metrics.monthlySeries.length === 0 ? (
              <p className="sa-muted">No cell assignment timestamps returned by the API yet.</p>
            ) : (
              <div className="sa-bar-chart">
                {(() => {
                  const maxVal = Math.max(...metrics.monthlySeries.map(([, c]) => c), 1);
                  return metrics.monthlySeries.map(([month, count]) => (
                    <div key={month} className="sa-bar-col">
                      <span className="sa-bar-num">{count}</span>
                      <div className="sa-bar-track">
                        <div
                          className="sa-bar-fill"
                          style={{ height: `${Math.max(8, Math.round((count / maxVal) * 100))}%` }}
                          title={`${month}: ${count} assignment events`}
                        />
                      </div>
                      <span className="sa-bar-label">{month}</span>
                    </div>
                  ));
                })()}
              </div>
            )}
            <div className="sa-chart-note">
              Note: Warehouse fact table records assignment events, not daily historical occupancy snapshots.
            </div>
          </ChartCard>

          {/* Chart 2: Assignments / Population by Prisoner Classification */}
          <ChartCard
            title="2. Prisoner Security Classification Distribution"
            subtitle="Aligned with ReportsController & vw_assignmentbyclassification"
            badge="Live Operational Data"
          >
            {metrics.classifications.length === 0 ? (
              <p className="sa-muted">No classification records available.</p>
            ) : (
              <div className="sa-horiz-bars">
                {metrics.classifications.map(([cls, count]) => {
                  const pct = metrics.totalPrisoners
                    ? Math.round((count / metrics.totalPrisoners) * 100)
                    : 0;
                  return (
                    <div key={cls} className="sa-hbar-row">
                      <div className="sa-hbar-meta">
                        <strong>{cls}</strong>
                        <span>
                          {count.toLocaleString()} ({pct}%)
                        </span>
                      </div>
                      <div className="sa-hbar-track">
                        <div className="sa-hbar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ChartCard>

          {/* Chart 3: Cell Assignment Activity */}
          <ChartCard
            title="3. Cell Assignment Activity"
            subtitle="Active vs. Released assignment events (vw_cellassignmentactivity)"
            badge="Assignment Events"
          >
            <div className="sa-split-metrics">
              <div className="sa-metric-tile">
                <span>Active Assignments (ReleasedAt IS NULL)</span>
                <strong>{metrics.activeAssignmentsCount.toLocaleString()}</strong>
              </div>
              <div className="sa-metric-tile">
                <span>Released Assignments</span>
                <strong>{metrics.releasedAssignmentsCount.toLocaleString()}</strong>
              </div>
              <div className="sa-metric-tile">
                <span>Total Logged Assignment Events</span>
                <strong>{data.assignments.length.toLocaleString()}</strong>
              </div>
            </div>
          </ChartCard>

          {/* Chart 4: Cell Occupancy Overview */}
          <ChartCard
            title="4. Cell Occupancy Overview"
            subtitle="Calculated strictly from active CellAssignments against cell capacity"
            badge="Real-Time"
          >
            <div className="sa-occupancy-bars">
              {[
                { label: "Available (0 Occupants)", count: metrics.emptyAvailableCells, cls: "avail" },
                { label: "Partially Occupied", count: metrics.partiallyOccupiedCells, cls: "partial" },
                { label: "Full Capacity", count: metrics.fullCells, cls: "full" },
              ].map((item) => {
                const pct = metrics.totalCells ? Math.round((item.count / metrics.totalCells) * 100) : 0;
                return (
                  <div key={item.label} className="sa-hbar-row">
                    <div className="sa-hbar-meta">
                      <strong>{item.label}</strong>
                      <span>
                        {item.count} cells ({pct}%)
                      </span>
                    </div>
                    <div className="sa-hbar-track">
                      <div className={`sa-hbar-fill sa-occ-${item.cls}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </ChartCard>

          {/* Chart 5: Visitation Appointment Statistics */}
          <ChartCard
            title="5. Visitation Appointment Statistics"
            subtitle="Current appointment distribution across lifecycle statuses"
            badge="Visitation"
          >
            <div className="sa-status-grid">
              {Object.entries(metrics.visitStatusCounts).map(([st, cnt]) => (
                <div key={st} className="sa-status-stat">
                  <StatusBadge status={st} />
                  <strong>{cnt}</strong>
                </div>
              ))}
            </div>
          </ChartCard>
        </div>
      )}

      {/* Recent System Activity (Audit Logs) */}
      <section className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Recent System Activity</h3>
            <p className="sa-card-sub">Latest read-only audit trail entries from AuditLogsController</p>
          </div>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => onNavigate("system-audit")}
          >
            View All Audit Logs
          </button>
        </div>
        <DataTable
          loading={loading}
          rows={data.auditLogs}
          keyField={(r, i) => r.auditLogID ?? r.auditLogId ?? i}
          emptyTitle="No audit logs returned"
          emptyDescription="Audit entries will appear here as authenticated operations occur."
          columns={[
            {
              key: "createdAt",
              header: "Timestamp",
              render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleString() : "—"),
            },
            {
              key: "user",
              header: "Actor",
              render: (r) => r.userName || r.user?.fullName || r.user?.email || `User #${r.userID ?? "System"}`,
            },
            {
              key: "action",
              header: "Action",
              render: (r) => <StatusBadge status={r.action || "EVENT"} />,
            },
            {
              key: "entityName",
              header: "Module / Entity",
              render: (r) => `${r.entityName || "—"} ${r.entityID ? `#${r.entityID}` : ""}`,
            },
            {
              key: "description",
              header: "Details",
              render: (r) => formatAuditDescription(r.description, r.action, r.entityName),
            },
          ]}
        />
      </section>
    </div>
  );
}