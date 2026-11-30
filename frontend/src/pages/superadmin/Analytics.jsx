import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Building2, Database, Download, Users } from "lucide-react";
import {
  ChartCard,
  DataTable,
  ErrorState,
  LoadingSpinner,
  StatCard,
} from "../../components/superadmin/SuperAdminUI";
import { wbcApi } from "../../services/wbcApi";

const fmt = (n) => Number(n ?? 0).toLocaleString();

function formatDateTime(value) {
  if (!value) return "Never loaded";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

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
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const load = useCallback(async () => {
    if (invalidRange) return;
    setLoading(true);
    setError("");
    try {
      // Filtering happens in the warehouse query, not in the browser.
      setData(await wbcApi.warehouse.analytics({ from: dateFrom, to: dateTo }));
    } catch (err) {
      setError(err.message || "Unable to load warehouse analytics.");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, invalidRange]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const monthly = useMemo(() => data?.monthly ?? [], [data]);
  const classification = useMemo(() => data?.classification ?? [], [data]);
  const cellActivity = useMemo(() => data?.cellActivity ?? [], [data]);
  const kpis = data?.kpis ?? {};

  const filteredEvents = useMemo(
    () => monthly.reduce((sum, m) => sum + Number(m.total || 0), 0),
    [monthly]
  );
  const maxMonthly = Math.max(1, ...monthly.map((m) => Number(m.total) || 0));
  const maxClass = Math.max(1, ...classification.map((c) => Number(c.total) || 0));

  const exportMonthlyCsv = () =>
    downloadCsv(
      "wbc-monthly-assignment-trends.csv",
      ["Month", "Total Assignment Events", "Currently Active", "Released"],
      monthly.map((r) => [r.yearMonth, r.total, r.active, r.released])
    );

  const exportClassificationCsv = () =>
    downloadCsv(
      "wbc-assignments-by-classification.csv",
      ["Classification", "Total Assignment Events", "Active", "Released"],
      classification.map((r) => [r.classification, r.total, r.active, r.released])
    );

  const exportCellActivityCsv = () =>
    downloadCsv(
      "wbc-cell-assignment-activity.csv",
      ["Cell Number", "Security Level", "Capacity", "Total Events", "Active", "Released", "Avg Days Held"],
      cellActivity.map((r) => [
        r.cellNumber,
        r.securityLevel,
        r.capacity,
        r.assignments,
        r.active,
        r.released,
        r.avgDaysHeld,
      ])
    );

  // First load only; later reloads (date change / refresh) keep the page on screen.
  if (loading && !data) return <LoadingSpinner label="Loading data warehouse analytics..." />;
  if (error && !data) return <ErrorState title="Warehouse Unavailable" message={error} onRetry={load} />;
  if (!data) return null;

  const show = (...views) => subView === "analytics-overview" || subView === "analytics-export" || views.includes(subView);

  return (
    <div className="sa-stack">
      <div className="sa-banner sa-banner-info">
        <Database size={16} />
        <span>
          <strong>Source:</strong> <code>{data.source}</code> via <code>/api/warehouse/analytics</code> (read-only,
          Super Admin only). Generated {formatDateTime(data.generatedAtUtc)}.
        </span>
      </div>

      {error && (
        <div className="sa-banner sa-banner-warn" role="alert">
          <span>
            {error}{" "}
            <button type="button" className="sa-btn sa-btn-ghost" onClick={load}>
              Retry
            </button>
          </span>
        </div>
      )}

      <div className="sa-kpi-grid">
        <StatCard title="Prisoners (warehouse)" value={fmt(kpis.prisoners)} icon={Users} accent="blue" />
        <StatCard
          title="Cells"
          value={fmt(kpis.cells)}
          subtitle={`Total capacity ${fmt(kpis.capacity)}`}
          icon={Building2}
          accent="green"
        />
        <StatCard title="Active Assignments" value={fmt(kpis.activeAssignments)} icon={Activity} accent="amber" />
        <StatCard title="Released Assignments" value={fmt(kpis.releasedAssignments)} icon={Activity} accent="blue" />
      </div>

      <div className="sa-card">
        <div className="sa-card-header">
          <div>
            <h3>Analytical Filter & Export Controls</h3>
            <p className="sa-card-sub">
              Filter assignment events by AssignedAt date range (applied in the warehouse query) and export CSV reports.
              KPI cards above are always all-time.
            </p>
          </div>
          <div className="sa-row-actions">
            <button type="button" className="sa-btn sa-btn-secondary" onClick={exportMonthlyCsv} disabled={!monthly.length}>
              <Download size={15} /> Monthly Trends CSV
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={exportClassificationCsv}
              disabled={!classification.length}
            >
              <Download size={15} /> Classification CSV
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={exportCellActivityCsv} disabled={!cellActivity.length}>
              <Download size={15} /> Cell Activity CSV
            </button>
          </div>
        </div>

        <div className="sa-toolbar">
          <div className="sa-toolbar-filters">
            <label className="sa-filter-group">
              <span>From Date</span>
              <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
            </label>
            <label className="sa-filter-group">
              <span>To Date</span>
              <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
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
            {invalidRange ? (
              <strong>“From” must be on or before “To”.</strong>
            ) : loading ? (
              "Updating…"
            ) : (
              <>
                Filtered Assignment Events: <strong>{fmt(filteredEvents)}</strong>
              </>
            )}
          </div>
        </div>
      </div>

      {show("analytics-monthly") && (
        <ChartCard
          title="Monthly Cell Assignment Trends"
          subtitle="Assignment events grouped by AssignedAt month (FactCellAssignment)"
          badge={`${monthly.length} Month(s)`}
        >
          {monthly.length > 0 && (
            <div className="sa-bar-chart">
              {monthly.map((m) => (
                <div key={m.yearMonth} className="sa-bar-col">
                  <span className="sa-bar-num">{fmt(m.total)}</span>
                  <div className="sa-bar-track">
                    <div
                      className="sa-bar-fill"
                      style={{ height: `${Math.max(8, Math.round(((Number(m.total) || 0) / maxMonthly) * 100))}%` }}
                      title={`${m.yearMonth}: ${fmt(m.total)} events (${fmt(m.active)} active, ${fmt(m.released)} released)`}
                    />
                  </div>
                  <span className="sa-bar-label">{m.yearMonth}</span>
                </div>
              ))}
            </div>
          )}
          <DataTable
            keyField="yearMonth"
            rows={monthly}
            emptyTitle="No assignment events"
            emptyDescription="No assignment events found in the selected date range."
            columns={[
              { key: "yearMonth", header: "Year-Month", render: (r) => <strong>{r.yearMonth}</strong> },
              { key: "total", header: "Total Events", render: (r) => fmt(r.total) },
              { key: "active", header: "Active (Unreleased)", render: (r) => fmt(r.active) },
              { key: "released", header: "Released", render: (r) => fmt(r.released) },
            ]}
          />
          <div className="sa-chart-note">
            The warehouse fact table records assignment events, not daily historical occupancy snapshots.
          </div>
        </ChartCard>
      )}

      {show("analytics-classification") && (
        <ChartCard
          title="Assignments by Prisoner Classification"
          subtitle="Distribution of assignment events across security classifications"
          badge={`${classification.length} Classification(s)`}
        >
          {classification.length === 0 ? (
            <p className="sa-muted">No classification assignment data for the selected date range.</p>
          ) : (
            <div className="sa-horiz-bars">
              {classification.map((row) => {
                const value = Number(row.total) || 0;
                const pct = filteredEvents ? Math.round((value / filteredEvents) * 100) : 0;
                return (
                  <div key={row.classification} className="sa-hbar-row">
                    <div className="sa-hbar-meta">
                      <strong>{row.classification}</strong>
                      <span>
                        {fmt(value)} events ({pct}%) · {fmt(row.active)} active
                      </span>
                    </div>
                    <div className="sa-hbar-track">
                      <div className="sa-hbar-fill" style={{ width: `${Math.round((value / maxClass) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ChartCard>
      )}

      {show("analytics-cell-activity") && (
        <ChartCard
          title="Top Cell Assignment Activity"
          subtitle="Most active housing units ranked by assignment events and average time held"
          badge="Top 20 Cells"
        >
          <DataTable
            keyField="cellNumber"
            rows={cellActivity}
            emptyTitle="No cell activity"
            emptyDescription="No assignment events found in the selected date range."
            columns={[
              { key: "cellNumber", header: "Cell Number", render: (r) => <strong>{r.cellNumber}</strong> },
              { key: "securityLevel", header: "Security Level" },
              { key: "capacity", header: "Capacity" },
              { key: "assignments", header: "Total Events", render: (r) => fmt(r.assignments) },
              { key: "active", header: "Active Occupants", render: (r) => fmt(r.active) },
              { key: "released", header: "Released Events", render: (r) => fmt(r.released) },
              { key: "avgDaysHeld", header: "Avg Days Held", render: (r) => r.avgDaysHeld ?? "—" },
            ]}
          />
        </ChartCard>
      )}

      {(
        <ChartCard title="Gender Distribution" subtitle="Warehouse prisoner dimension (not date-filtered)">
          <DataTable
            keyField="gender"
            rows={data.gender || []}
            columns={[
              { key: "gender", header: "Gender", render: (r) => <strong>{r.gender}</strong> },
              { key: "total", header: "Prisoners", render: (r) => fmt(r.total) },
            ]}
          />
        </ChartCard>
      )}

      <ChartCard title="Data Freshness" subtitle="Last successful ETL load per source table (ETLControl)">
        <DataTable
          keyField="sourceTable"
          rows={data.etl || []}
          columns={[
            { key: "sourceTable", header: "Source Table" },
            { key: "lastSuccessfulLoad", header: "Last Successful Load", render: (r) => formatDateTime(r.lastSuccessfulLoad) },
          ]}
        />
      </ChartCard>
    </div>
  );
}