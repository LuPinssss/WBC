import React, { useCallback, useEffect, useState } from "react";
import { Activity, Building2, Database, Users } from "lucide-react";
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

function BarList({ rows, labelKey, valueKey, emptyText = "No data." }) {
  if (!rows || rows.length === 0) return <p className="sa-muted">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((r) => Number(r[valueKey]) || 0));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {rows.map((r) => {
        const value = Number(r[valueKey]) || 0;
        return (
          <div key={r[labelKey]} className="sa-hbar-row">
            <div className="sa-hbar-meta">
              <strong>{r[labelKey]}</strong>
              <span>{fmt(value)}</span>
            </div>
            <div className="sa-hbar-track">
              <div className="sa-hbar-fill" style={{ width: `${Math.round((value / max) * 100)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function WarehouseBI({ refreshSignal }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await wbcApi.warehouse.analytics());
    } catch (err) {
      setError(err.message || "Unable to load warehouse analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  if (loading && !data) return <LoadingSpinner label="Loading data warehouse analytics..." />;
  if (error) return <ErrorState title="Warehouse Unavailable" message={error} onRetry={load} />;
  if (!data) return null;

  const k = data.kpis || {};

  return (
    <div className="sa-stack">
      <div className="sa-banner sa-banner-info">
        <Database size={16} />
        <span>
          <strong>Source:</strong> <code>{data.source}</code> via <code>/api/warehouse/analytics</code>{" "}
          (read-only, Super Admin only). Generated {formatDateTime(data.generatedAtUtc)}.
        </span>
      </div>

      <div className="sa-kpi-grid">
        <StatCard title="Prisoners (warehouse)" value={fmt(k.prisoners)} icon={Users} accent="blue" />
        <StatCard title="Cells" value={fmt(k.cells)} subtitle={`Total capacity ${fmt(k.capacity)}`} icon={Building2} accent="green" />
        <StatCard title="Active Assignments" value={fmt(k.activeAssignments)} icon={Activity} accent="amber" />
        <StatCard title="Released Assignments" value={fmt(k.releasedAssignments)} icon={Activity} accent="blue" />
      </div>

      <ChartCard
        title="Monthly Assignment Trends"
        subtitle="Assignment events grouped by month (FactCellAssignment)"
        badge={`${(data.monthly || []).length} Month(s)`}
      >
        <DataTable
          keyField="yearMonth"
          rows={data.monthly || []}
          columns={[
            { key: "yearMonth", header: "Year-Month", render: (r) => <strong>{r.yearMonth}</strong> },
            { key: "total", header: "Total Events", render: (r) => fmt(r.total) },
            { key: "active", header: "Active (Unreleased)", render: (r) => fmt(r.active) },
            { key: "released", header: "Released", render: (r) => fmt(r.released) },
          ]}
        />
      </ChartCard>

      <ChartCard title="Assignments by Security Classification" subtitle="All assignment events, by prisoner classification">
        <BarList rows={data.classification} labelKey="classification" valueKey="total" />
      </ChartCard>

      <ChartCard title="Prisoners by Gender" subtitle="Warehouse prisoner dimension">
        <BarList rows={data.gender} labelKey="gender" valueKey="total" />
      </ChartCard>

      <ChartCard title="Busiest Cells (Top 20)" subtitle="Most assignment events and average time held">
        <DataTable
          keyField="cellNumber"
          rows={data.cellActivity || []}
          columns={[
            { key: "cellNumber", header: "Cell", render: (r) => <strong>{r.cellNumber}</strong> },
            { key: "securityLevel", header: "Security Level" },
            { key: "capacity", header: "Capacity" },
            { key: "assignments", header: "Assignments", render: (r) => fmt(r.assignments) },
            { key: "avgDaysHeld", header: "Avg Days Held", render: (r) => r.avgDaysHeld ?? "—" },
          ]}
        />
      </ChartCard>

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