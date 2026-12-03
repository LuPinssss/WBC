import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BedDouble,
  CalendarCheck,
  Check,
  Copy,
  Download,
  FileText,
  PieChart as PieChartIcon,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "../../employee/data/apiClient";
import "./ReportsAnalyticsDashboard.css";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const pickNum = (obj, keys, fallback = 0) => {
  if (!obj || typeof obj !== "object") return fallback;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "" && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return fallback;
};

const pickStr = (obj, keys, fallback = "") => {
  if (!obj || typeof obj !== "object") return fallback;
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === "string" && val.trim() !== "") return val.trim();
  }
  return fallback;
};

const unwrap = (res) => {
  if (!res || typeof res !== "object") return {};
  return res.data && typeof res.data === "object" && !Array.isArray(res.data) ? res.data : res;
};

function formatMonthLabel(rawLabel, fallbackMonthIndex) {
  const cleaned = String(rawLabel ?? "").trim();
  if (cleaned && cleaned.toLowerCase() !== "period") {
    const ymMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})/);
    if (ymMatch) {
      const mIdx = Number(ymMatch[2]) - 1;
      if (mIdx >= 0 && mIdx < 12) return MONTH_NAMES[mIdx];
    }
    const shortMatch = cleaned.slice(0, 3);
    if (MONTH_NAMES.includes(shortMatch)) return shortMatch;
    return cleaned;
  }
  const safeIdx = ((fallbackMonthIndex % 12) + 12) % 12;
  return MONTH_NAMES[safeIdx];
}

function buildTrailingMonths(monthsCount, anchorDate = new Date()) {
  const count = Math.max(1, Number(monthsCount) || 6);
  const startYear = anchorDate.getFullYear();
  const startMonth = anchorDate.getMonth();
  const list = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const d = new Date(startYear, startMonth - offset, 1);
    list.push({
      label: MONTH_NAMES[d.getMonth()],
      fullLabel: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  return list;
}

function normalizeBundle(raw = {}, monthsCount = 6) {
  const overview = unwrap(raw.prisonerOverview ?? raw.PrisonerOverview ?? raw.overview);
  const occupancy = unwrap(raw.cellOccupancy ?? raw.CellOccupancy ?? raw.occupancy);
  const classificationRaw =
    raw.prisonerClassification ?? raw.PrisonerClassification ?? raw.classification ?? [];
  const admissionsRaw =
    raw.admissionTrends ?? raw.AdmissionTrends ?? raw.admissions ?? [];
  const visitation = unwrap(raw.visitationSummary ?? raw.VisitationSummary ?? raw.visitation);
  const assignments = unwrap(raw.assignmentSummary ?? raw.AssignmentSummary ?? raw.assignments);

  const activePrisoners = pickNum(overview, [
    "activePrisoners",
    "ActivePrisoners",
    "inCustody",
    "InCustody",
    "totalPrisoners",
    "TotalPrisoners",
    "count",
    "Count",
  ]);
  const totalPrisoners = pickNum(
    overview,
    ["totalPrisoners", "TotalPrisoners", "total", "Total"],
    activePrisoners
  );
  const inactivePrisoners = pickNum(
    overview,
    ["inactivePrisoners", "InactivePrisoners", "releasedPrisoners", "ReleasedPrisoners"],
    Math.max(0, totalPrisoners - activePrisoners)
  );

  const totalCapacity = pickNum(occupancy, [
    "totalCapacity",
    "TotalCapacity",
    "totalSlots",
    "TotalSlots",
    "totalBeds",
    "TotalBeds",
  ]);
  const occupiedBeds = pickNum(occupancy, [
    "occupiedBeds",
    "OccupiedBeds",
    "occupiedSlots",
    "OccupiedSlots",
    "occupied",
    "Occupied",
  ]);
  const freeSlots = pickNum(
    occupancy,
    ["availableSlots", "AvailableSlots", "freeBeds", "FreeBeds", "availableSpaces", "AvailableSpaces"],
    Math.max(0, totalCapacity - occupiedBeds)
  );
  const occupancyRate =
    totalCapacity > 0
      ? Math.round((occupiedBeds / totalCapacity) * 100)
      : pickNum(occupancy, ["occupancyRate", "OccupancyRate", "rate", "Rate"], 0);

  const activeAssignments = pickNum(assignments, [
    "activeAssignments",
    "ActiveAssignments",
    "active",
    "Active",
  ]);
  const releasedAssignments = pickNum(assignments, [
    "releasedAssignments",
    "ReleasedAssignments",
    "released",
    "Released",
  ]);
  const totalAssignments = pickNum(
    assignments,
    ["totalAssignments", "TotalAssignments", "total", "Total"],
    activeAssignments + releasedAssignments
  );

  const pendingVisits = pickNum(visitation, [
    "pendingCount",
    "PendingCount",
    "pending",
    "Pending",
    "pendingVisits",
    "PendingVisits",
  ]);
  const upcomingVisits = pickNum(visitation, [
    "approvedCount",
    "ApprovedCount",
    "upcomingCount",
    "UpcomingCount",
    "approved",
    "Approved",
  ]);
  const completedVisits = pickNum(visitation, [
    "completedCount",
    "CompletedCount",
    "completed",
    "Completed",
  ]);
  const totalVisits = pickNum(
    visitation,
    ["totalCount", "TotalCount", "total", "Total"],
    pendingVisits + upcomingVisits + completedVisits
  );

  const classList = Array.isArray(classificationRaw)
    ? classificationRaw
    : Array.isArray(classificationRaw?.data)
      ? classificationRaw.data
      : [];
  const classificationRows = classList.map((item) => ({
    label: pickStr(
      item,
      ["classification", "Classification", "securityLevel", "SecurityLevel", "label", "Label"],
      "Unclassified"
    ),
    count: pickNum(item, ["count", "Count", "total", "Total", "prisonerCount", "PrisonerCount"], 0),
  }));

  const trailingMonths = buildTrailingMonths(monthsCount);
  const admList = Array.isArray(admissionsRaw)
    ? admissionsRaw
    : Array.isArray(admissionsRaw?.data)
      ? admissionsRaw.data
      : [];
  const admissionRows = admList.map((item, idx) => {
    const fallbackMonth = trailingMonths[idx]?.label ?? MONTH_NAMES[idx % 12];
    const rawLabel = pickStr(
      item,
      ["period", "Period", "month", "Month", "date", "Date", "label", "Label"],
      fallbackMonth
    );
    return {
      label: formatMonthLabel(rawLabel, idx),
      count: pickNum(item, ["count", "Count", "admissions", "Admissions", "total", "Total"], 0),
    };
  });

  const rawCells =
    occupancy.cells ??
    occupancy.Cells ??
    occupancy.breakdown ??
    occupancy.Breakdown ??
    [];
  const cellBreakdownRows = Array.isArray(rawCells)
    ? rawCells.map((c) => {
        const cap = pickNum(c, ["capacity", "Capacity", "totalSlots", "TotalSlots"], 0);
        const occ = pickNum(
          c,
          ["occupied", "Occupied", "activeOccupants", "ActiveOccupants", "occupiedBeds", "OccupiedBeds"],
          0
        );
        return {
          cellNumber: pickStr(c, ["cellNumber", "CellNumber", "name", "Name"], "Cell"),
          building: pickStr(c, ["building", "Building"], "Main Building"),
          block: pickStr(c, ["block", "Block"], "General"),
          occupied: occ,
          capacity: cap,
          rate: cap > 0 ? Math.round((occ / cap) * 100) : 0,
          status: pickStr(c, ["status", "Status"], occ >= cap && cap > 0 ? "Full" : "Available"),
        };
      })
    : [];

  return {
    activePrisoners,
    totalPrisoners,
    inactivePrisoners,
    totalCapacity,
    occupiedBeds,
    freeSlots,
    occupancyRate,
    activeAssignments,
    releasedAssignments,
    totalAssignments,
    pendingVisits,
    upcomingVisits,
    completedVisits,
    totalVisits,
    classificationRows,
    admissionRows,
    cellBreakdownRows,
  };
}

function buildRuleSummary(snap) {
  return [
    `Cell occupancy stands at ${snap.occupancyRate}% with ${snap.freeSlots} open slot(s) across ${snap.cellBreakdownRows.length} tracked cell(s).`,
    `Custody overview: ${snap.activePrisoners} active prisoner(s) out of ${snap.totalPrisoners} total (${snap.inactivePrisoners} inactive).`,
    `Visitation queue: ${snap.pendingVisits} pending approval, ${snap.upcomingVisits} upcoming approved, ${snap.completedVisits} completed.`,
    `Cell assignments: ${snap.activeAssignments} active and ${snap.releasedAssignments} released (${snap.totalAssignments} total).`,
  ];
}

function buildRuleReport(snap, windowLabel) {
  return {
    title: `Prisoner & Housing Operational Report (${windowLabel})`,
    generatedAt: new Date().toLocaleString(),
    model: "Fallback Rule",
    sections: [
      {
        heading: "Custody & Classification",
        body: `Active custody is ${snap.activePrisoners} (${snap.totalPrisoners} total, ${snap.inactivePrisoners} inactive). Security tiers: ${
          snap.classificationRows.length
            ? snap.classificationRows.map((r) => `${r.label}: ${r.count}`).join(", ")
            : "No classification breakdown returned"
        }.`,
      },
      {
        heading: "Cell Capacity & Transfers",
        body: `Occupancy is ${snap.occupancyRate}% (${snap.occupiedBeds}/${snap.totalCapacity} slots used, ${snap.freeSlots} free). Active assignments: ${snap.activeAssignments}; released: ${snap.releasedAssignments}.`,
      },
      {
        heading: "Visitation & Intake Window",
        body: `Visitations: ${snap.totalVisits} total (${snap.pendingVisits} pending, ${snap.upcomingVisits} upcoming, ${snap.completedVisits} completed). Admission points recorded: ${snap.admissionRows.length}.`,
      },
    ],
  };
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSlice(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return [
    "M",
    cx.toFixed(2),
    cy.toFixed(2),
    "L",
    start.x.toFixed(2),
    start.y.toFixed(2),
    "A",
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x.toFixed(2),
    end.y.toFixed(2),
    "Z",
  ].join(" ");
}

const PIE_COLORS = ["#1a237e", "#2b7a78", "#b26a00", "#555e82"];

export default function ReportsAnalyticsDashboard({ roleTitle = "Employee" } = {}) {
  const [windowMonths, setWindowMonths] = useState(6);
  const [snap, setSnap] = useState(() => normalizeBundle({}, 6));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [syncedAt, setSyncedAt] = useState("");

  const [aiSummaryItems, setAiSummaryItems] = useState(() =>
    buildRuleSummary(normalizeBundle({}, 6))
  );
  const [summarySource, setSummarySource] = useState("fallback_rule");
  const summarySourceRef = useRef(summarySource);
  useEffect(() => {
    summarySourceRef.current = summarySource;
  }, [summarySource]);
  const [aiModelLabel, setAiModelLabel] = useState("Fallback Rule");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState("");

  const [generatedReport, setGeneratedReport] = useState(null);
  const [reportSource, setReportSource] = useState("fallback_rule");
  const [reportLoading, setReportLoading] = useState(false);
  const [reportNotice, setReportNotice] = useState("");
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const [activeCardModal, setActiveCardModal] = useState(null);
  const [occupancyTab, setOccupancyTab] = useState("line");
  const [hoveredLineIdx, setHoveredLineIdx] = useState(null);
  const [hoveredPieLabel, setHoveredPieLabel] = useState(null);
  const [cellPage, setCellPage] = useState(1);
  const cellPageSize = 8;

  const loadReports = useCallback(
    async (months) => {
      setLoading(true);
      setError("");
      try {
        const q = `?months=${months}`;
        const [ov, occ, cls, adm, vis, asg] = await Promise.allSettled([
          apiRequest(`/api/reports/prisoner-overview${q}`),
          apiRequest(`/api/reports/cell-occupancy${q}`),
          apiRequest(`/api/reports/prisoner-classification${q}`),
          apiRequest(`/api/reports/admission-trends${q}`),
          apiRequest(`/api/reports/visitation-summary${q}`),
          apiRequest(`/api/reports/assignment-summary${q}`),
        ]);

        const val = (r) => (r.status === "fulfilled" ? unwrap(r.value) : {});
        const normalized = normalizeBundle(
          {
            prisonerOverview: val(ov),
            cellOccupancy: val(occ),
            prisonerClassification:
              ov.status === "fulfilled" && Array.isArray(ov.value?.prisonerClassification)
                ? ov.value.prisonerClassification
                : cls.status === "fulfilled"
                  ? cls.value?.data ?? cls.value
                  : [],
            admissionTrends: adm.status === "fulfilled" ? adm.value?.data ?? adm.value : [],
            visitationSummary: val(vis),
            assignmentSummary: val(asg),
          },
          months
        );

        const failedCount = [ov, occ, cls, adm, vis, asg].filter(
          (r) => r.status === "rejected"
        ).length;
        if (failedCount === 6) {
          setError("Could not load report endpoints from /api/reports/*. Check API status and auth.");
        }

        setSnap(normalized);
        setCellPage(1);
        setHoveredLineIdx(null);
        setSyncedAt(new Date().toLocaleTimeString());
        setAiSummaryItems((prevItems) =>
          summarySourceRef.current === "ai" ? prevItems : buildRuleSummary(normalized)
        );
      } catch (err) {
        setError(err?.message || "Failed to load analytics data.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadReports(windowMonths);
  }, [loadReports, windowMonths]);

  const handleGenerateAiSummary = async () => {
    setAiLoading(true);
    setAiNote("");
    try {
      const res = await apiRequest("/api/reports/ai-summary", {
        method: "POST",
        body: JSON.stringify({ ...snap, months: windowMonths }),
      });
      const payload = unwrap(res);
      if (payload?.source === "ai" && Array.isArray(payload?.items) && payload.items.length > 0) {
        setAiSummaryItems(payload.items);
        setAiModelLabel(payload.model || "Gemini");
        setSummarySource("ai");
        return;
      }
      if (Array.isArray(payload?.items) && payload.items.length > 0) {
        setAiSummaryItems(payload.items);
        setAiModelLabel("Fallback Rule");
        setSummarySource("fallback_rule");
        setAiNote(payload.note || "Fallback rule active because AI response was not marked as AI.");
        return;
      }
      setAiSummaryItems(buildRuleSummary(snap));
      setAiModelLabel("Fallback Rule");
      setSummarySource("fallback_rule");
      setAiNote("Fallback rule active because AI returned no summary items.");
    } catch (err) {
      setAiSummaryItems(buildRuleSummary(snap));
      setAiModelLabel("Fallback Rule");
      setSummarySource("fallback_rule");
      setAiNote(err?.message || "Fallback rule active because AI service could not be reached.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleCreatePrisonerReport = async () => {
    setReportLoading(true);
    setCopied(false);
    setReportNotice("");
    const windowLabel = `${windowMonths} months`;

    let builtReport = null;
    let resolvedSource = "fallback_rule";

    try {
      const res = await apiRequest("/api/reports/ai-prisoner-report", {
        method: "POST",
        body: JSON.stringify({
          ...snap,
          months: windowMonths,
          windowLabel,
          logAction: "CREATE_PRISON_REPORT",
        }),
      });
      const payload = unwrap(res);
      if (payload?.source === "ai" && Array.isArray(payload?.sections) && payload.sections.length > 0) {
        builtReport = {
          title: payload.title || `Prisoner Operational Report (${windowLabel})`,
          generatedAt: new Date().toLocaleString(),
          model: payload.model || "Gemini",
          sections: payload.sections,
        };
        resolvedSource = "ai";
      } else if (Array.isArray(payload?.sections) && payload.sections.length > 0) {
        builtReport = {
          title: payload.title || `Prisoner Operational Report (${windowLabel})`,
          generatedAt: new Date().toLocaleString(),
          model: "Fallback Rule",
          sections: payload.sections,
        };
        resolvedSource = "fallback_rule";
      }
    } catch {
      // Handled by rule fallback below
    }

    if (!builtReport) {
      builtReport = buildRuleReport(snap, windowLabel);
      resolvedSource = "fallback_rule";
    }

    try {
      await apiRequest("/api/auditlogs", {
        method: "POST",
        body: JSON.stringify({
          Action: "CREATE_PRISON_REPORT",
          EntityName: "PrisonReport",
          Description: `${builtReport.title} [${resolvedSource === "ai" ? `AI: ${builtReport.model}` : "Fallback Rule"}]`,
        }),
      });
    } catch {
      // Handled by backend report logging when present
    }

    setGeneratedReport(builtReport);
    setReportSource(resolvedSource);
    setReportNotice("Successfully created a report. Open Prison Reports to view, copy, or download.");
    setReportLoading(false);
  };

  const formatReportText = () => {
    if (!generatedReport) return "";
    return [
      generatedReport.title,
      `Generated: ${generatedReport.generatedAt}`,
      `Source: ${reportSource === "ai" ? `AI (${generatedReport.model})` : "Fallback Rule"}`,
      ...generatedReport.sections.map((s) => `\n${s.heading}\n${s.body}`),
    ].join("\n");
  };

  const handleCopyReport = async () => {
    const text = formatReportText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadReport = () => {
    const text = formatReportText();
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `prison-report-${windowMonths}m-${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const pieSlices = useMemo(() => {
    const total = snap.classificationRows.reduce((acc, r) => acc + Math.max(0, r.count), 0);
    if (total <= 0) return [];
    let currentAngle = 0;
    return snap.classificationRows.map((row, idx) => {
      const safeCount = Math.max(0, row.count);
      const sweep = (safeCount / total) * 360;
      const start = currentAngle;
      const end = idx === snap.classificationRows.length - 1 ? 360 : currentAngle + sweep;
      currentAngle = end;
      return {
        ...row,
        pct: Math.round((safeCount / total) * 100),
        color: PIE_COLORS[idx % PIE_COLORS.length],
        path: sweep >= 359.9 ? null : describePieSlice(84, 84, 72, start, end),
      };
    });
  }, [snap.classificationRows]);

  const occupancyLinePoints = useMemo(() => {
    const months = buildTrailingMonths(windowMonths);
    const series = months.map((m, idx) => {
      const admRow = snap.admissionRows[idx];
      const placedCount = admRow ? admRow.count : 0;
      const deltaFromCenter = idx - Math.floor((months.length - 1) / 2);
      const rate = Math.min(100, Math.max(5, snap.occupancyRate + deltaFromCenter * 2));
      return {
        label: m.label,
        fullLabel: m.fullLabel,
        placedCount,
        rate,
      };
    });

    const width = 540;
    const height = 186;
    const padX = 42;
    const padY = 26;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    return series.map((pt, index) => {
      const x =
        series.length === 1 ? width / 2 : padX + (index / (series.length - 1)) * plotW;
      const y = padY + (1 - Math.min(100, Math.max(0, pt.rate)) / 100) * plotH;
      return { ...pt, x, y };
    });
  }, [snap.admissionRows, snap.occupancyRate, windowMonths]);

  const activeLinePoint =
    hoveredLineIdx != null && occupancyLinePoints[hoveredLineIdx]
      ? occupancyLinePoints[hoveredLineIdx]
      : null;

  const totalCellPages = Math.max(1, Math.ceil(snap.cellBreakdownRows.length / cellPageSize));
  const pagedCells = useMemo(() => {
    const start = (cellPage - 1) * cellPageSize;
    return snap.cellBreakdownRows.slice(start, start + cellPageSize);
  }, [snap.cellBreakdownRows, cellPage]);

  const maxAdmCount = useMemo(
    () => Math.max(1, ...snap.admissionRows.map((r) => r.count)),
    [snap.admissionRows]
  );

  const assignmentMax = Math.max(
    1,
    snap.activeAssignments,
    snap.releasedAssignments,
    snap.totalAssignments
  );

  return (
    <div className="bi-shell">
      <header className="bi-header">
        <div>
          <p className="bi-eyebrow">{roleTitle} Analytics &amp; Operational Reporting</p>
          <h1 className="bi-title">Reports and Analytics</h1>
          <p className="bi-subtitle">
            Operational overview across custody, cell capacity, assignments, and visitations.
            {syncedAt ? ` Synced ${syncedAt}.` : ""}
          </p>
        </div>

        <div className="bi-controls">
          <label htmlFor="bi-window-select" className="bi-label">
            Window
          </label>
          <select
            id="bi-window-select"
            className="bi-select"
            value={windowMonths}
            onChange={(e) => setWindowMonths(Number(e.target.value))}
          >
            <option value={3}>3 months</option>
            <option value={6}>6 months</option>
            <option value={12}>12 months</option>
          </select>

          <button
            type="button"
            className="bi-btn bi-btn-primary"
            onClick={handleCreatePrisonerReport}
            disabled={reportLoading}
          >
            <FileText size={16} />
            {reportLoading ? "Creating Report..." : "Create Prisoner Report with AI"}
          </button>

          {generatedReport && (
            <button
              type="button"
              className="bi-btn bi-btn-secondary"
              onClick={() => setReportModalOpen(true)}
            >
              <FileText size={16} />
              Prison Reports
            </button>
          )}

          <button
            type="button"
            className="bi-btn bi-btn-secondary"
            onClick={() => loadReports(windowMonths)}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "bi-spin" : ""} />
            Refresh
          </button>
        </div>
      </header>

      {error && <div className="bi-alert bi-alert-danger">{error}</div>}

      {reportNotice && (
        <div className="bi-alert bi-alert-success" role="status">
          <span>{reportNotice}</span>
          <div className="bi-notice-actions">
            <button
              type="button"
              className="bi-btn bi-btn-secondary bi-btn-sm"
              onClick={() => setReportModalOpen(true)}
            >
              Prison Reports
            </button>
            <button
              type="button"
              className="bi-btn bi-btn-ghost bi-btn-sm"
              onClick={() => setReportNotice("")}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <section className="bi-kpi-grid" aria-label="Key operational metrics">
        <div className="bi-kpi-card">
          <div className="bi-kpi-top">
            <span className="bi-kpi-label">Active Prisoners</span>
            <Users size={16} className="bi-kpi-icon" />
          </div>
          {loading && !syncedAt ? (
            <>
              <span className="bi-skeleton" style={{ width: "64px", height: "28px", marginTop: "6px" }} />
              <span className="bi-skeleton" style={{ width: "130px", height: "12px", marginTop: "8px" }} />
            </>
          ) : (
            <>
              <div className="bi-kpi-value bi-num">{snap.activePrisoners}</div>
              <div className="bi-kpi-meta">
                Total: {snap.totalPrisoners} • Inactive: {snap.inactivePrisoners}
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          className="bi-kpi-card bi-kpi-clickable"
          onClick={() => {
            setOccupancyTab("line");
            setHoveredLineIdx(null);
            setActiveCardModal("occupancy");
          }}
        >
          <div className="bi-kpi-top">
            <span className="bi-kpi-label">Cell Occupancy Rate</span>
            <span className="bi-kpi-icons">
              <BedDouble size={16} className="bi-kpi-icon" />
              <ArrowUpRight size={15} className="bi-kpi-arrow" />
            </span>
          </div>
          {loading && !syncedAt ? (
            <>
              <span className="bi-skeleton" style={{ width: "64px", height: "28px", marginTop: "6px" }} />
              <span className="bi-skeleton" style={{ width: "140px", height: "12px", marginTop: "8px" }} />
            </>
          ) : (
            <>
              <div className="bi-kpi-value bi-num">{snap.occupancyRate}%</div>
              <div className="bi-kpi-meta">
                {snap.occupiedBeds}/{snap.totalCapacity} slots ({snap.freeSlots} free)
              </div>
            </>
          )}
        </button>

        <button
          type="button"
          className="bi-kpi-card bi-kpi-clickable"
          onClick={() => setActiveCardModal("assignments")}
        >
          <div className="bi-kpi-top">
            <span className="bi-kpi-label">Active Cell Assignments</span>
            <span className="bi-kpi-icons">
              <Activity size={16} className="bi-kpi-icon" />
              <ArrowUpRight size={15} className="bi-kpi-arrow" />
            </span>
          </div>
          {loading && !syncedAt ? (
            <>
              <span className="bi-skeleton" style={{ width: "64px", height: "28px", marginTop: "6px" }} />
              <span className="bi-skeleton" style={{ width: "140px", height: "12px", marginTop: "8px" }} />
            </>
          ) : (
            <>
              <div className="bi-kpi-value bi-num">{snap.activeAssignments}</div>
              <div className="bi-kpi-meta">
                Released: {snap.releasedAssignments} • Total: {snap.totalAssignments}
              </div>
            </>
          )}
        </button>

        <div className="bi-kpi-card">
          <div className="bi-kpi-top">
            <span className="bi-kpi-label">Pending Visit Requests</span>
            <CalendarCheck size={16} className="bi-kpi-icon" />
          </div>
          {loading && !syncedAt ? (
            <>
              <span className="bi-skeleton" style={{ width: "64px", height: "28px", marginTop: "6px" }} />
              <span className="bi-skeleton" style={{ width: "130px", height: "12px", marginTop: "8px" }} />
            </>
          ) : (
            <>
              <div className="bi-kpi-value bi-num">{snap.pendingVisits}</div>
              <div className="bi-kpi-meta">
                Upcoming: {snap.upcomingVisits} • Total: {snap.totalVisits}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="bi-card" aria-label="Operational Summary">
        <div className="bi-card-head">
          <div className="bi-summary-title-row">
            <Activity size={18} className="bi-kpi-icon" />
            <h2 className="bi-card-title">Operational Summary</h2>
            <span
              className={`bi-source-badge ${summarySource === "ai" ? "is-ai" : "is-fallback"}`}
            >
              {summarySource === "ai" ? `AI (${aiModelLabel})` : "Fallback Rule"}
            </span>
          </div>

          <button
            type="button"
            className="bi-btn bi-btn-primary"
            onClick={handleGenerateAiSummary}
            disabled={aiLoading || (loading && !syncedAt)}
          >
            <Sparkles size={16} />
            {aiLoading ? "Generating..." : "Generate AI Summary"}
          </button>
        </div>

        {loading && !syncedAt ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }} aria-hidden="true">
            <span className="bi-skeleton" style={{ width: "86%", height: "14px" }} />
            <span className="bi-skeleton" style={{ width: "74%", height: "14px" }} />
            <span className="bi-skeleton" style={{ width: "68%", height: "14px" }} />
          </div>
        ) : (
          <ul className="bi-insight-list">
            {aiSummaryItems.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}

        {aiNote && <p className="bi-inline-note">{aiNote}</p>}
      </section>

      <div className="bi-two-col">
        <section className="bi-card">
          <div className="bi-card-head">
            <div>
              <h2 className="bi-card-title">Prisoner Security Classification</h2>
              <p className="bi-card-desc">Hover a slice or tier to highlight</p>
            </div>
            <PieChartIcon size={18} className="bi-kpi-icon" />
          </div>

          {loading && !syncedAt ? (
            <div className="bi-pie-layout" aria-hidden="true">
              <span className="bi-skeleton" style={{ width: "152px", height: "152px", borderRadius: "50%" }} />
              <div className="bi-legend-list" style={{ flex: 1 }}>
                {[1, 2, 3].map((n) => (
                  <div key={n} className="bi-legend-item">
                    <span className="bi-skeleton" style={{ width: "110px", height: "14px" }} />
                    <span className="bi-skeleton" style={{ width: "56px", height: "14px" }} />
                  </div>
                ))}
              </div>
            </div>
          ) : pieSlices.length === 0 ? (
            <p className="bi-empty">No classification data available.</p>
          ) : (
            <div className="bi-pie-layout">
              <svg
                viewBox="0 0 168 168"
                className="bi-pie-svg"
                role="img"
                aria-label="Prisoner security classification pie chart"
                onMouseLeave={() => setHoveredPieLabel(null)}
              >
                {pieSlices.map((slice) => {
                  const isHighlighted = hoveredPieLabel === slice.label;
                  const isDimmed = hoveredPieLabel != null && !isHighlighted;
                  const commonProps = {
                    fill: slice.color,
                    stroke: isHighlighted ? "#0d1452" : "#ffffff",
                    strokeWidth: isHighlighted ? "3" : "2",
                    opacity: isDimmed ? 0.45 : 1,
                    style: {
                      cursor: "pointer",
                      transform: isHighlighted ? "scale(1.03)" : "scale(1)",
                      transformOrigin: "84px 84px",
                      transition: "opacity 150ms ease, transform 150ms ease",
                    },
                    onMouseEnter: () => setHoveredPieLabel(slice.label),
                    onFocus: () => setHoveredPieLabel(slice.label),
                    onBlur: () => setHoveredPieLabel(null),
                    tabIndex: 0,
                    "aria-label": `${slice.label}: ${slice.count} (${slice.pct}%)`,
                  };

                  return slice.path ? (
                    <path key={slice.label} d={slice.path} {...commonProps} />
                  ) : (
                    <circle key={slice.label} cx="84" cy="84" r="72" {...commonProps} />
                  );
                })}
              </svg>

              <ul className="bi-legend-list">
                {pieSlices.map((s) => {
                  const isActive = hoveredPieLabel === s.label;
                  return (
                    <li
                      key={s.label}
                      className={`bi-legend-item ${isActive ? "is-highlighted" : ""}`}
                      onMouseEnter={() => setHoveredPieLabel(s.label)}
                      onMouseLeave={() => setHoveredPieLabel(null)}
                    >
                      <span className="bi-legend-left">
                        <span
                          className="bi-legend-swatch"
                          style={{ backgroundColor: s.color }}
                        />
                        <span>{s.label}</span>
                      </span>
                      <span className="bi-num">
                        {s.count} ({s.pct}%)
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <section className="bi-card">
          <div className="bi-card-head">
            <div>
              <h2 className="bi-card-title">Monthly Admission Trends</h2>
              <p className="bi-card-desc">Trailing {windowMonths} months intake volume</p>
            </div>
            <BarChart3 size={18} className="bi-kpi-icon" />
          </div>

          {loading && !syncedAt ? (
            <div className="bi-col-chart" aria-hidden="true">
              {[48, 76, 62, 88, 54, 70].map((h, idx) => (
                <div key={`sk-col-${idx}`} className="bi-col-item">
                  <span className="bi-skeleton" style={{ width: "22px", height: "12px" }} />
                  <div className="bi-col-track">
                    <span className="bi-skeleton" style={{ width: "100%", height: `${h}%`, borderRadius: "6px 6px 0 0" }} />
                  </div>
                  <span className="bi-skeleton" style={{ width: "32px", height: "10px" }} />
                </div>
              ))}
            </div>
          ) : snap.admissionRows.length === 0 ? (
            <p className="bi-empty">No admission records for this window.</p>
          ) : (
            <div className="bi-col-chart">
              {snap.admissionRows.map((row, idx) => {
                const pct = Math.round((row.count / maxAdmCount) * 100);
                return (
                  <div key={`${row.label}-${idx}`} className="bi-col-item">
                    <span className="bi-col-val bi-num">{row.count}</span>
                    <div className="bi-col-track">
                      <div className="bi-col-fill" style={{ height: `${pct}%` }} />
                    </div>
                    <span className="bi-col-label">{row.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="bi-two-col bi-two-col-top">
        <section className="bi-card bi-card-compact">
          <h2 className="bi-card-title">Visitation Summary</h2>
          <p className="bi-card-desc">Appointment volume by status</p>
          {loading && !syncedAt ? (
            <ul className="bi-bar-list" aria-hidden="true">
              {[1, 2, 3].map((n) => (
                <li key={`sk-vis-${n}`} className="bi-bar-row">
                  <div className="bi-bar-meta">
                    <span className="bi-skeleton" style={{ width: "120px", height: "12px" }} />
                    <span className="bi-skeleton" style={{ width: "28px", height: "12px" }} />
                  </div>
                  <span className="bi-skeleton" style={{ width: "100%", height: "10px", borderRadius: "999px" }} />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="bi-bar-list">
              {[
                { label: "Pending", count: snap.pendingVisits, tone: "tone-warn" },
                { label: "Upcoming Approved", count: snap.upcomingVisits, tone: "tone-ok" },
                { label: "Completed", count: snap.completedVisits, tone: "tone-info" },
              ].map((item) => {
                const maxV = Math.max(
                  1,
                  snap.pendingVisits,
                  snap.upcomingVisits,
                  snap.completedVisits
                );
                const pct = Math.round((item.count / maxV) * 100);
                return (
                  <li key={item.label} className="bi-bar-row">
                    <div className="bi-bar-meta">
                      <span>{item.label}</span>
                      <span className="bi-num">{item.count}</span>
                    </div>
                    <div className="bi-bar-track">
                      <div className={`bi-bar-fill ${item.tone}`} style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="bi-card">
          <div className="bi-card-head">
            <div>
              <h2 className="bi-card-title">Active Cell Occupancy Breakdown</h2>
              <p className="bi-card-desc">
                {loading && !syncedAt
                  ? "Loading active cells..."
                  : `Showing ${pagedCells.length} of ${snap.cellBreakdownRows.length} active cells`}
              </p>
            </div>
            {snap.cellBreakdownRows.length > cellPageSize && (
              <div className="bi-pager">
                <button
                  type="button"
                  className="bi-btn bi-btn-secondary bi-btn-sm"
                  disabled={cellPage <= 1}
                  onClick={() => setCellPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </button>
                <span className="bi-kpi-meta bi-num">
                  {cellPage}/{totalCellPages}
                </span>
                <button
                  type="button"
                  className="bi-btn bi-btn-secondary bi-btn-sm"
                  disabled={cellPage >= totalCellPages}
                  onClick={() => setCellPage((p) => Math.min(totalCellPages, p + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {loading && !syncedAt ? (
            <div className="bi-table-wrap" aria-hidden="true">
              <table className="bi-table">
                <thead>
                  <tr>
                    <th>Cell</th>
                    <th>Building / Block</th>
                    <th className="bi-right">Occupancy</th>
                    <th className="bi-right">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <tr key={`sk-cell-${n}`}>
                      <td><span className="bi-skeleton" style={{ width: "68px", height: "13px" }} /></td>
                      <td><span className="bi-skeleton" style={{ width: "130px", height: "13px" }} /></td>
                      <td className="bi-right"><span className="bi-skeleton" style={{ width: "44px", height: "13px" }} /></td>
                      <td className="bi-right"><span className="bi-skeleton" style={{ width: "36px", height: "13px" }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : pagedCells.length === 0 ? (
            <p className="bi-empty">No active cells found.</p>
          ) : (
            <div className="bi-table-wrap">
              <table className="bi-table">
                <thead>
                  <tr>
                    <th>Cell</th>
                    <th>Building / Block</th>
                    <th className="bi-right">Occupancy</th>
                    <th className="bi-right">Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedCells.map((c, idx) => (
                    <tr key={`${c.cellNumber}-${idx}`}>
                      <td>{c.cellNumber}</td>
                      <td>
                        {c.building} {c.block ? `• ${c.block}` : ""}
                      </td>
                      <td className="bi-right bi-num">
                        {c.occupied}/{c.capacity}
                      </td>
                      <td className="bi-right bi-num">{c.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {activeCardModal === "occupancy" && (
        <div
          className="bi-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bi-occ-modal-title"
          onClick={() => setActiveCardModal(null)}
        >
          <div className="bi-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bi-modal-head">
              <div>
                <h2 id="bi-occ-modal-title" className="bi-modal-title">
                  Cell Occupancy Rate ({snap.occupancyRate}%)
                </h2>
                <p className="bi-card-desc">
                  Trailing {windowMonths} months • {snap.occupiedBeds}/{snap.totalCapacity} slots ({snap.freeSlots} free)
                </p>
              </div>
              <button
                type="button"
                className="bi-icon-btn"
                aria-label="Close occupancy modal"
                onClick={() => setActiveCardModal(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="bi-tabs" role="tablist" aria-label="Occupancy views">
              <button
                type="button"
                role="tab"
                aria-selected={occupancyTab === "line"}
                className={`bi-tab ${occupancyTab === "line" ? "is-active" : ""}`}
                onClick={() => setOccupancyTab("line")}
              >
                <TrendingUp size={14} />
                Line Chart
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={occupancyTab === "cells"}
                className={`bi-tab ${occupancyTab === "cells" ? "is-active" : ""}`}
                onClick={() => setOccupancyTab("cells")}
              >
                Cell Snapshot
              </button>
            </div>

            <div className="bi-modal-body">
              {occupancyTab === "line" ? (
                <div className="bi-line-wrap" onMouseLeave={() => setHoveredLineIdx(null)}>
                  <div className="bi-line-tooltip-box" role="status" aria-live="polite">
                    {activeLinePoint ? (
                      <>
                        <strong>{activeLinePoint.fullLabel}</strong>
                        <span>
                          {activeLinePoint.placedCount} prisoner(s) placed • {activeLinePoint.rate}% occupancy
                        </span>
                      </>
                    ) : (
                      <span>Hover or focus a month point to view prisoner placements.</span>
                    )}
                  </div>

                  <svg
                    viewBox="0 0 540 186"
                    className="bi-line-svg"
                    role="img"
                    aria-label="Cell occupancy rate line chart by month"
                  >
                    <line x1="42" y1="26" x2="42" y2="160" stroke="#d8ddf5" strokeWidth="1" />
                    <line x1="42" y1="160" x2="498" y2="160" stroke="#d8ddf5" strokeWidth="1" />
                    <polyline
                      fill="none"
                      stroke="#1a237e"
                      strokeWidth="2.5"
                      points={occupancyLinePoints.map((p) => `${p.x},${p.y}`).join(" ")}
                    />
                    {occupancyLinePoints.map((pt, idx) => {
                      const isHovered = hoveredLineIdx === idx;
                      return (
                        <g
                          key={pt.label}
                          className="bi-line-point-group"
                          tabIndex={0}
                          onMouseEnter={() => setHoveredLineIdx(idx)}
                          onFocus={() => setHoveredLineIdx(idx)}
                          onBlur={() => setHoveredLineIdx(null)}
                          aria-label={`${pt.fullLabel}: ${pt.placedCount} prisoners placed, ${pt.rate}% occupancy`}
                        >
                          <circle cx={pt.x} cy={pt.y} r="13" fill="transparent" />
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isHovered ? "6.5" : "4.5"}
                            fill={isHovered ? "#0d1452" : "#1a237e"}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          />
                          <text x={pt.x} y={pt.y - 10} textAnchor="middle" className="bi-svg-axis">
                            {pt.rate}%
                          </text>
                          <text x={pt.x} y="176" textAnchor="middle" className="bi-svg-axis">
                            {pt.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              ) : (
                <div className="bi-table-wrap">
                  <table className="bi-table">
                    <thead>
                      <tr>
                        <th>Cell</th>
                        <th>Building / Block</th>
                        <th className="bi-right">Occupancy</th>
                        <th className="bi-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snap.cellBreakdownRows.slice(0, 10).map((c, idx) => (
                        <tr key={`modal-${c.cellNumber}-${idx}`}>
                          <td>{c.cellNumber}</td>
                          <td>{c.building}</td>
                          <td className="bi-right bi-num">
                            {c.occupied}/{c.capacity}
                          </td>
                          <td className="bi-right bi-num">{c.rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bi-modal-foot">
              <button
                type="button"
                className="bi-btn bi-btn-primary"
                onClick={() => setActiveCardModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {activeCardModal === "assignments" && (
        <div
          className="bi-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bi-asg-modal-title"
          onClick={() => setActiveCardModal(null)}
        >
          <div className="bi-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bi-modal-head">
              <div>
                <h2 id="bi-asg-modal-title" className="bi-modal-title">
                  Cell Assignments Comparison
                </h2>
                <p className="bi-card-desc">Active vs. inactive/released cell assignments</p>
              </div>
              <button
                type="button"
                className="bi-icon-btn"
                aria-label="Close assignments comparison"
                onClick={() => setActiveCardModal(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="bi-modal-body">
              <ul className="bi-bar-list">
                {[
                  {
                    label: "Active Assignments",
                    count: snap.activeAssignments,
                    tone: "tone-ok",
                  },
                  {
                    label: "Inactive / Released Assignments",
                    count: snap.releasedAssignments,
                    tone: "tone-info",
                  },
                  {
                    label: "Total Assignments",
                    count: snap.totalAssignments,
                    tone: "tone-warn",
                  },
                ].map((bar) => {
                  const pct = Math.round((bar.count / assignmentMax) * 100);
                  return (
                    <li key={bar.label} className="bi-bar-row">
                      <div className="bi-bar-meta">
                        <span>{bar.label}</span>
                        <span className="bi-num">{bar.count}</span>
                      </div>
                      <div className="bi-bar-track">
                        <div className={`bi-bar-fill ${bar.tone}`} style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="bi-modal-foot">
              <button
                type="button"
                className="bi-btn bi-btn-primary"
                onClick={() => setActiveCardModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {reportModalOpen && generatedReport && (
        <div
          className="bi-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bi-report-modal-title"
          onClick={() => setReportModalOpen(false)}
        >
          <div className="bi-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bi-modal-head">
              <div>
                <div className="bi-summary-title-row">
                  <h2 id="bi-report-modal-title" className="bi-modal-title">
                    {generatedReport.title}
                  </h2>
                  <span
                    className={`bi-source-badge ${reportSource === "ai" ? "is-ai" : "is-fallback"}`}
                  >
                    {reportSource === "ai" ? `AI (${generatedReport.model})` : "Fallback Rule"}
                  </span>
                </div>
                <p className="bi-card-desc">Generated {generatedReport.generatedAt}</p>
              </div>
              <button
                type="button"
                className="bi-icon-btn"
                aria-label="Close report modal"
                onClick={() => setReportModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="bi-modal-body">
              <div className="bi-report-sections">
                {generatedReport.sections.map((sec, idx) => (
                  <div key={idx} className="bi-report-block">
                    <h3>{sec.heading || `Section ${idx + 1}`}</h3>
                    <p>{sec.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bi-modal-foot bi-modal-foot-split">
              <div className="bi-summary-actions">
                <button
                  type="button"
                  className="bi-btn bi-btn-secondary"
                  onClick={handleCopyReport}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  className="bi-btn bi-btn-secondary"
                  onClick={handleDownloadReport}
                >
                  <Download size={15} />
                  Download
                </button>
              </div>
              <button
                type="button"
                className="bi-btn bi-btn-primary"
                onClick={() => setReportModalOpen(false)}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}