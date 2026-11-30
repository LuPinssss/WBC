import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Database, Download, Info } from "lucide-react";
import { ChartCard, ErrorState, LoadingSpinner } from "../../components/superadmin/SuperAdminUI";
import { unwrapList, wbcApi } from "../../services/wbcApi";

function downloadCsv(filename, headers, rows) {
  const escape = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(escape).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Analytics({ subView = "analytics-overview", refreshSignal }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [reports, setReports] = useState({
    prisonerOverview: null,
    cellOccupancy: null,
    prisonerClassification: null,
    admissionTrends: null,
    visitationSummary: null,
    assignmentSummary: null,
  });
  const [assignments, setAssignments] = useState([]);
  const [prisoners, setPrisoners] = useState([]);
  const [cells, setCells] = useState([]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        wbcApi.reports.prisonerOverview(),
        wbcApi.reports.cellOccupancy(),
        wbcApi.reports.prisonerClassification(),
        wbcApi.reports.admissionTrends(),
        wbcApi.reports.visitationSummary(),
        wbcApi.reports.assignmentSummary(),
        wbcApi.cellAssignments.getAll(),
        wbcApi.prisoners.getAll(),
        wbcApi.cells.getAll(),
      ]);

      const val = (i) => (results[i].status === "fulfilled" ? results[i].value : null);

      setReports({
        prisonerOverview: val(0),
        cellOccupancy: val(1),
        prisonerClassification: val(2),
        admissionTrends: val(3),
        visitationSummary: val(4),
        assignmentSummary: val(5),
      });
      setAssignments(unwrapList(val(6)));
      setPrisoners(unwrapList(val(7)));
      setCells(unwrapList(val(8)));

      if (results.every((r) => r.status === "rejected")) {
        setError(results[0].reason?.message || "Unable to load analytical report endpoints.");
      }
    } catch (err) {
      setError(err.message || "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, refreshSignal]);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      const raw = a.assignedAt ?? a.AssignedAt;
      if (!raw) return true;
      const iso = String(raw).slice(0, 10);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    });
  }, [assignments, dateFrom, dateTo]);

  // 1. Monthly Assignment Trends (mirrors vw_monthlyassignmenttrends)
  const monthlyTrends = useMemo(() => {
    const map = new Map();
    filteredAssignments.forEach((a) => {
      const raw = a.assignedAt ?? a.AssignedAt;
      if (!raw) return;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const cur = map.get(key) || { month: key, total: 0, active: 0, released: 0 };
      cur.total += 1;
      if (a.releasedAt || a.ReleasedAt) cur.released += 1;
      else cur.active += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [filteredAssignments]);

  // 2. Assignment by Classification (mirrors vw_assignmentbyclassification)
  const byClassification = useMemo(() => {
    const pClassMap = new Map();
    prisoners.forEach((p) => {
      pClassMap.set(p.prisonerID ?? p.prisonerId ?? p.id, p.securityClassification || "Unclassified");
    });
    const counts = new Map();
    filteredAssignments.forEach((a) => {
      const cls = pClassMap.get(a.prisonerID ?? a.prisonerId) || "Unclassified";
      counts.set(cls, (counts.get(cls) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([classification, count]) => ({ classification, count }));
  }, [filteredAssignments, prisoners]);

  // 3. Cell Assignment Activity (mirrors vw_cellassignmentactivity)
  const cellActivity = useMemo(() => {
    const cellMap = new Map();
    cells.forEach((c) => {
      cellMap.set(c.cellID ?? c.cellId ?? c.id, c);
    });
    const agg = new Map();
    filteredAssignments.forEach((a) => {
      const cid = a.cellID ?? a.cellId;
      const cell = cellMap.get(cid);
      const cur = agg.get(cid) || {
        cellId: cid,
        cellNumber: cell?.cellNumber || `Cell #${cid}`,
        securityLevel: cell?.securityLevel || "—",
        capacity: cell?.capacity ?? "—",
        totalEvents: 0,
        activeCount: 0,
        releasedCount: 0,
      };
      cur.totalEvents += 1;
      if (a.releasedAt || a.ReleasedAt) cur.releasedCount += 1;
      else cur.activeCount += 1;
      agg.set(cid, cur);
    });
    return Array.from(agg.values())
      .sort((a, b) => b.totalEvents - a.totalEvents)
      .slice(0, 15);
  }, [filteredAssignments, cells]);

  const exportMonthlyCsv = () => {
    downloadCsv(
      "wbc-monthly-assignment-trends.csv",
      ["Month", "Total Assignment Events", "Currently Active", "Released"],
      monthlyTrends.map((r) => [r.month, r.total, r.active, r.released])
    );
  };

  const exportCellActivityCsv = () => {
    downloadCsv(
      "wbc-cell-assignment-activity.csv",
      ["Cell ID", "Cell Number", "Security Level", "Capacity", "Total Events", "Active", "Released"],
      cellActivity.map((r) => [
        r.cellId,
        r.cellNumber,
        r.securityLevel,
        r.capacity,
        r.totalEvents,
        r.activeCount,
        r.releasedCount,
      ])
    );
  };

  if (loading) return <LoadingSpinner label="Aggregating reports and analytical views..." />;
  if (error) return <ErrorState message={error} onRetry={loadAnalytics} />;

  return (
    <div className="sa-stack">
      <div className="sa-banner sa-banner-info">
        <Info size={16} />
        <span>
          <strong>Data Warehouse Integration Note:</strong> Warehouse views{" "}
          <code>vw_monthlyassignmenttrends</code>, <code>vw_assignmentbyclassification</code>, and{" "}
          <code>vw_cellassignmentactivity</code> reside in <code>wbc_warehouse</code> (queried by Python{" "}
          <code>bi-dashboard/queries.py</code>). Until a dedicated C# Warehouse proxy controller is exposed, these charts compute identical event-grain aggregations directly from live <code>/api/CellAssignments</code> and <code>/api/Reports/*</code> endpoints without fabricating historical snapshots.
        </span>
      </div>

      {/* Date Filter & Export Bar */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Analytical Filter & Export Controls</h3>
            <p className="sa-card-sub">Filter assignment event series by AssignedAt date range and export CSV reports.</p>
          </div>
          <div className="sa-row-actions">
            <button type="button" className="sa-btn sa-btn-secondary" onClick={exportMonthlyCsv}>
              <Download size={15} /> Export Monthly Trends CSV
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={exportCellActivityCsv}>
              <Download size={15} /> Export Cell Activity CSV
            </button>
          </div>
        </div>

        <div className="sa-toolbar">
          <div className="sa-toolbar-filters">
            <label className="sa-filter-group">
              <span>From Date</span>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </label>
            <label className="sa-filter-group">
              <span>To Date</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </label>
            {(dateFrom || dateTo) && (
              <button
                type="button"
                className="sa-btn sa-btn-ghost"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                Clear Dates
              </button>
            )}
          </div>
          <div className="sa-muted-xs">
            Filtered Assignment Events: <strong>{filteredAssignments.length.toLocaleString()}</strong>
          </div>
        </div>
      </div>

      {/* 1. Monthly Assignment Trends */}
      {(subView === "analytics-overview" || subView === "analytics-monthly" || subView === "analytics-export") && (
        <ChartCard
          title="Monthly Cell Assignment Trends (vw_monthlyassignmenttrends)"
          subtitle="Event counts grouped by assignment month"
          badge={`${monthlyTrends.length} Month(s)`}
        >
          {monthlyTrends.length === 0 ? (
            <p className="sa-muted">No assignment events found in the selected date range.</p>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Year-Month</th>
                    <th>Total Assignment Events</th>
                    <th>Active (Unreleased)</th>
                    <th>Released</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyTrends.map((row) => (
                    <tr key={row.month}>
                      <td>
                        <strong>{row.month}</strong>
                      </td>
                      <td>{row.total.toLocaleString()}</td>
                      <td>{row.active.toLocaleString()}</td>
                      <td>{row.released.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ChartCard>
      )}

      {/* 2. Assignment Distribution by Classification */}
      {(subView === "analytics-overview" || subView === "analytics-classification" || subView === "analytics-export") && (
        <ChartCard
          title="Assignments by Prisoner Classification (vw_assignmentbyclassification)"
          subtitle="Distribution of assignment events across security classifications"
          badge="Classification Breakdown"
        >
          {byClassification.length === 0 ? (
            <p className="sa-muted">No classification assignment data available.</p>
          ) : (
            <div className="sa-horiz-bars">
              {byClassification.map((row) => {
                const total = filteredAssignments.length || 1;
                const pct = Math.round((row.count / total) * 100);
                return (
                  <div key={row.classification} className="sa-hbar-row">
                    <div className="sa-hbar-meta">
                      <strong>{row.classification}</strong>
                      <span>
                        {row.count.toLocaleString()} events ({pct}%)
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
      )}

      {/* 3. Cell Assignment Activity */}
      {(subView === "analytics-overview" || subView === "analytics-cell-activity" || subView === "analytics-export") && (
        <ChartCard
          title="Top Cell Assignment Activity (vw_cellassignmentactivity)"
          subtitle="Most active housing units ranked by total recorded assignment events"
          badge="Top 15 Cells"
        >
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Cell Number</th>
                  <th>Security Level</th>
                  <th>Capacity</th>
                  <th>Total Assignment Events</th>
                  <th>Active Occupants</th>
                  <th>Released Events</th>
                </tr>
              </thead>
              <tbody>
                {cellActivity.map((c) => (
                  <tr key={c.cellId}>
                    <td>
                      <strong>{c.cellNumber}</strong>
                    </td>
                    <td>{c.securityLevel}</td>
                    <td>{c.capacity}</td>
                    <td>{c.totalEvents}</td>
                    <td>{c.activeCount}</td>
                    <td>{c.releasedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      )}

      {/* Raw ReportsController Endpoint Status */}
      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>ReportsController Endpoint Verification</h3>
            <p className="sa-card-sub">Live responses from the 6 ASP.NET Core reporting endpoints.</p>
          </div>
          <Database size={18} className="sa-text-primary" />
        </div>
        <div className="sa-mini-stats">
          {[
            ["/api/Reports/prisoner-overview", reports.prisonerOverview],
            ["/api/Reports/cell-occupancy", reports.cellOccupancy],
            ["/api/Reports/prisoner-classification", reports.prisonerClassification],
            ["/api/Reports/admission-trends", reports.admissionTrends],
            ["/api/Reports/visitation-summary", reports.visitationSummary],
            ["/api/Reports/assignment-summary", reports.assignmentSummary],
          ].map(([ep, payload]) => (
            <div key={ep}>
              <span className="sa-mono">{ep}</span>
              <strong>{payload ? "Connected (200 OK)" : "No payload / Unavailable"}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}