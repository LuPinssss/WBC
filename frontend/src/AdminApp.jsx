
import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "./services/adminApi";
import { wbcApi } from "./services/wbcApi";
import { getAuthSession } from "./api/client";

import AdminLayout from "./layouts/AdminLayout";
import { ADMIN_NAV_SECTIONS } from "./components/admin/AdminSidebar";
import UserManagement from "./pages/superadmin/UserManagement";
import VisitorManagement from "./pages/superadmin/VisitorManagement";
import VisitationManagement from "./pages/superadmin/VisitationManagement";
import ReportsAnalyticsDashboard from "./components/reports/ReportsAnalyticsDashboard";
import EmployeeProfile from "./employee/pages/profile/EmployeeProfile";

const ADMIN_ROUTE_BY_TAB = {
  overview: "admin-dashboard-overview",
  users: "admin-users-list",
  prisoners: "admin-prisoners-records",
  sentences: "admin-prisoners-sentences",
  cells: "admin-cells-records",
  assignments: "admin-cells-assignments",
  restrictions: "admin-separation-restrictions",
  visitors: "admin-visitors-records",
  appointments: "admin-visitation-appointments",
  reports: "admin-reports-analytics",
  profile: "admin-account-profile",
};

const ADMIN_TAB_BY_ROUTE = Object.fromEntries(
  Object.entries(ADMIN_ROUTE_BY_TAB).map(([tab, route]) => [route, tab])
);

function getAdminRouteMeta(routeKey) {
  for (const section of ADMIN_NAV_SECTIONS) {
    const item = section.items.find((entry) => entry.key === routeKey);

    if (item) {
      return {
        sectionTitle: section.title,
        pageTitle: item.label,
      };
    }
  }

  return {
    sectionTitle: "A. Dashboard",
    pageTitle: "Overview",
  };
}

const PAGE_SIZE = 25;

function getVal(obj, ...keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null) {
      return obj[k];
    }
  }

  return "";
}

function formatDate(val) {
  if (!val) return "—";

  const d = new Date(val);

  if (Number.isNaN(d.getTime())) {
    return String(val);
  }

  return d.toLocaleDateString();
}

function formatDateTime(val) {
  if (!val) return "—";

  const d = new Date(val);

  if (Number.isNaN(d.getTime())) {
    return String(val);
  }

  return d.toLocaleString();
}

export default function AdminApp({ user, onLogout } = {}) {
  const [sessionUser, setSessionUser] = useState(() => user || getAuthSession());
  const effectiveUser = sessionUser;
  const [activeTab, setActiveTab] = useState("overview");
  const [visitorSubView, setVisitorSubView] = useState("visitors-records");
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [pendingProfileUpdates, setPendingProfileUpdates] = useState([]);

  const activeRoute =
    ADMIN_ROUTE_BY_TAB[activeTab] || ADMIN_ROUTE_BY_TAB.overview;

  const routeMeta = getAdminRouteMeta(activeRoute);

  const handleSelectRoute = (routeKey) => {
    if (routeKey === "admin-visitors-approvals") {
      setVisitorSubView("visitors-approvals");
      setActiveTab("visitors");
      return;
    }
    if (routeKey === "account-profile" || routeKey === "account-password") {
      setActiveTab("profile");
      return;
    }
    if (routeKey === "admin-visitors-records") {
      setVisitorSubView("visitors-records");
    }

    const nextTab = ADMIN_TAB_BY_ROUTE[routeKey];

    if (nextTab) {
      setActiveTab(nextTab);
    }
  };

  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [apiError, setApiError] = useState("");
  const [bannerMsg, setBannerMsg] = useState("");

  // Operational datasets permitted for Administrator role
  const [prisoners, setPrisoners] = useState([]);
  const [cells, setCells] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [restrictions, setRestrictions] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [sentences, setSentences] = useState([]);

  // Filtering and pagination
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  // Modal and verification state
  const [modalType, setModalType] = useState(null);
  const [verifiedIdInfo, setVerifiedIdInfo] = useState(null);
  const [overviewRejectId, setOverviewRejectId] = useState(null);
  const [overviewRejectReason, setOverviewRejectReason] = useState("");
  const [overviewRejectError, setOverviewRejectError] = useState("");

  // Form states
  const [prisonerForm, setPrisonerForm] = useState({
    firstName: "",
    lastName: "",
    dateOfBirth: "1990-01-01",
    gender: "Male",
    legalStatus: "Detainee",
    prisonerCategory: "General",
    securityClassification: "Medium",
    admissionDate: new Date().toISOString().slice(0, 10),
    status: "Active",
  });

  const [sentenceForm, setSentenceForm] = useState({
    prisonerID: "",
    caseNumber: "",
    offense: "",
    sentenceYears: 5,
    sentencingDate: new Date().toISOString().slice(0, 10),
    startDate: new Date().toISOString().slice(0, 10),
  });

  const [cellForm, setCellForm] = useState({
    cellNumber: "",
    capacity: 4,
    securityLevel: "Medium",
    cellType: "General",
    status: "Available",
  });

  const [assignmentForm, setAssignmentForm] = useState({
    prisonerID: "",
    cellID: "",
    remarks: "",
  });

  const [restrictionForm, setRestrictionForm] = useState({
    prisonerID1: "",
    prisonerID2: "",
    reason: "",
  });

  // Load operational data
  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setApiError("");

    try {
      const [
        prisonerRows,
        cellRows,
        assignmentRows,
        restrictionRows,
        visitorRows,
        appointmentRows,
        sentenceRows,
        profileUpdateRows,
      ] = await Promise.all([
        adminApi.getPrisoners(),
        adminApi.getCells(),
        adminApi.getCellAssignments(),
        adminApi.getSeparationRestrictions(),
        adminApi.getVisitors(),
        adminApi.getVisitAppointments(),
        adminApi.getSentences(),
        wbcApi.visitors.getProfileUpdateRequests("Pending").catch(() => []),
      ]);

      setPrisoners(prisonerRows);
      setCells(cellRows);
      setAssignments(assignmentRows);
      setRestrictions(restrictionRows);
      setVisitors(visitorRows);
      setAppointments(appointmentRows);
      setSentences(sentenceRows);
      setPendingProfileUpdates(Array.isArray(profileUpdateRows) ? profileUpdateRows : []);
    } catch (err) {
      setApiError(err.message || "Failed to load data from WBC.api.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  // Reset filters when changing pages
  useEffect(() => {
    setSearch("");
    setStatusFilter("ALL");
    setPage(1);
  }, [activeTab]);

  // Shared mutation handler
  const runMutation = async (
    apiCall,
    successMessage = "Changes saved."
  ) => {
    setApiError("");
    setBannerMsg("");
    setMutating(true);

    try {
      await apiCall();

      setBannerMsg(successMessage);
      setModalType(null);

      await loadAdminData();
    } catch (err) {
      setApiError(err.message || "Action failed.");
    } finally {
      setMutating(false);
    }
  };

  // Logout
  const handleLogoutClick = () => {
    if (typeof onLogout === "function") {
      onLogout();
      return;
    }

    localStorage.removeItem("wbc_auth");
    localStorage.removeItem("wbc_token");
    localStorage.removeItem("token");
    localStorage.removeItem("authToken");

    sessionStorage.clear();

    window.location.hash = "#/login";
    window.location.reload();
  };

  // Lookup maps for fast rendering
  const prisonerMap = useMemo(() => {
    const map = new Map();

    prisoners.forEach((p) => {
      const id = getVal(p, "prisonerID", "PrisonerID");

      map.set(
        id,
        `${getVal(p, "firstName", "FirstName")} ${getVal(
          p,
          "lastName",
          "LastName"
        )}`.trim()
      );
    });

    return map;
  }, [prisoners]);

  const cellMap = useMemo(() => {
    const map = new Map();

    cells.forEach((c) => {
      const id = getVal(c, "cellID", "CellID");

      map.set(id, getVal(c, "cellNumber", "CellNumber"));
    });

    return map;
  }, [cells]);

  const activeOccupancyByCell = useMemo(() => {
    const counts = new Map();

    assignments.forEach((a) => {
      const released = getVal(a, "releasedAt", "ReleasedAt");

      if (!released) {
        const cid = getVal(a, "cellID", "CellID");

        counts.set(cid, (counts.get(cid) || 0) + 1);
      }
    });

    return counts;
  }, [assignments]);

  // Dashboard summary KPIs
  const metrics = useMemo(() => {
    const activePrisoners = prisoners.filter(
      (p) =>
        String(getVal(p, "status", "Status")).toLowerCase() === "active"
    ).length;

    const activeAssignments = assignments.filter(
      (a) => !getVal(a, "releasedAt", "ReleasedAt")
    ).length;

    const totalCapacity = cells.reduce(
      (sum, c) =>
        sum + Number(getVal(c, "capacity", "Capacity") || 0),
      0
    );

    const occupancyRate =
      totalCapacity > 0
        ? ((activeAssignments / totalCapacity) * 100).toFixed(1)
        : "0.0";

    const pendingList = appointments.filter(
      (ap) =>
        String(getVal(ap, "status", "Status")).toLowerCase() ===
        "pending"
    );

    const activeRestrictions = restrictions.filter((r) =>
      Boolean(getVal(r, "isActive", "IsActive"))
    ).length;

    return {
      activePrisoners,
      activeAssignments,
      totalCapacity,
      occupancyRate,
      pendingList,
      pendingAppointments: pendingList.length,
      activeRestrictions,
    };
  }, [prisoners, assignments, cells, appointments, restrictions]);

  // Filtered datasets per tab
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (activeTab === "prisoners") {
      return prisoners.filter((p) => {
        const status = String(getVal(p, "status", "Status"));

        if (
          statusFilter !== "ALL" &&
          status.toLowerCase() !== statusFilter.toLowerCase()
        ) {
          return false;
        }

        if (!q) return true;

        const text = `${getVal(
          p,
          "prisonerID",
          "PrisonerID"
        )} ${getVal(p, "firstName", "FirstName")} ${getVal(
          p,
          "lastName",
          "LastName"
        )} ${getVal(
          p,
          "securityClassification",
          "SecurityClassification"
        )} ${getVal(p, "gender", "Gender")}`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "sentences") {
      return sentences.filter((s) => {
        if (!q) return true;

        const pid = getVal(s, "prisonerID", "PrisonerID");

        const text = `${getVal(
          s,
          "sentenceID",
          "SentenceID"
        )} ${pid} ${prisonerMap.get(pid) || ""} ${getVal(
          s,
          "caseNumber",
          "CaseNumber"
        )} ${getVal(
          s,
          "offense",
          "Offense",
          "crimeDescription"
        )}`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "cells") {
      return cells.filter((c) => {
        const status = String(getVal(c, "status", "Status"));

        if (
          statusFilter !== "ALL" &&
          status.toLowerCase() !== statusFilter.toLowerCase()
        ) {
          return false;
        }

        if (!q) return true;

        const text = `${getVal(c, "cellID", "CellID")} ${getVal(
          c,
          "cellNumber",
          "CellNumber"
        )} ${getVal(
          c,
          "securityLevel",
          "SecurityLevel"
        )} ${getVal(c, "cellType", "CellType")}`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "assignments") {
      return assignments.filter((a) => {
        const isReleased = Boolean(
          getVal(a, "releasedAt", "ReleasedAt")
        );

        if (statusFilter === "ACTIVE" && isReleased) return false;
        if (statusFilter === "RELEASED" && !isReleased) return false;

        if (!q) return true;

        const pid = getVal(a, "prisonerID", "PrisonerID");
        const cid = getVal(a, "cellID", "CellID");

        const text = `${getVal(
          a,
          "assignmentID",
          "AssignmentID"
        )} ${pid} ${prisonerMap.get(pid) || ""} ${cid} ${
          cellMap.get(cid) || ""
        }`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "restrictions") {
      return restrictions.filter((r) => {
        const active = Boolean(getVal(r, "isActive", "IsActive"));

        if (statusFilter === "ACTIVE" && !active) return false;
        if (statusFilter === "INACTIVE" && active) return false;

        if (!q) return true;

        const p1 = getVal(r, "prisonerID1", "PrisonerID1");
        const p2 = getVal(r, "prisonerID2", "PrisonerID2");

        const text = `${getVal(
          r,
          "restrictionID",
          "RestrictionID"
        )} ${p1} ${prisonerMap.get(p1) || ""} ${p2} ${
          prisonerMap.get(p2) || ""
        } ${getVal(r, "reason", "Reason")}`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "visitors") {
      return visitors.filter((v) => {
        if (!q) return true;

        const text = `${getVal(
          v,
          "visitorID",
          "VisitorID"
        )} ${getVal(v, "firstName", "FirstName")} ${getVal(
          v,
          "lastName",
          "LastName"
        )} ${getVal(v, "email", "Email")} ${getVal(
          v,
          "contactNumber",
          "ContactNumber",
          "phoneNumber"
        )}`.toLowerCase();

        return text.includes(q);
      });
    }

    if (activeTab === "appointments") {
      return appointments.filter((ap) => {
        const status = String(getVal(ap, "status", "Status"));

        if (
          statusFilter !== "ALL" &&
          status.toLowerCase() !== statusFilter.toLowerCase()
        ) {
          return false;
        }

        if (!q) return true;

        const pid = getVal(ap, "prisonerID", "PrisonerID");

        const text = `${getVal(
          ap,
          "appointmentID",
          "AppointmentID"
        )} ${getVal(ap, "visitorID", "VisitorID")} ${pid} ${
          prisonerMap.get(pid) || ""
        } ${status}`.toLowerCase();

        return text.includes(q);
      });
    }

    return [];
  }, [
    activeTab,
    search,
    statusFilter,
    prisoners,
    sentences,
    cells,
    assignments,
    restrictions,
    visitors,
    appointments,
    prisonerMap,
    cellMap,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRows.length / PAGE_SIZE)
  );

  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(
    () =>
      filteredRows.slice(
        (safePage - 1) * PAGE_SIZE,
        safePage * PAGE_SIZE
      ),
    [filteredRows, safePage]
  );

  // Visitor ID verification
  const handleViewVisitorId = async (visitorId) => {
    setApiError("");

    try {
      const res = await adminApi.getVisitorVerificationId(visitorId);

      setVerifiedIdInfo({
        visitorId,
        value:
          res?.identificationNumber ||
          res?.verificationId ||
          res?.decryptedId ||
          JSON.stringify(res),
      });
    } catch (err) {
      setApiError(
        err.message ||
          "Unable to decrypt visitor identification number."
      );
    }
  };

  const adminNotifications = useMemo(() => {
    const list = [];
    (pendingProfileUpdates || []).forEach((req) => {
      const fields = (req.changedFields || []).map((f) => f.label).join(", ");
      list.push({
        id: `profile-req-${req.requestId}`,
        severity: "warn",
        title: `Profile Update: ${req.visitorName} (Visitor #${req.visitorID})`,
        description: `Pending approval${fields ? `: ${fields}` : ""}.`,
        route: "admin-visitors-approvals",
      });
    });
    if (metrics.pendingAppointments > 0) {
      list.push({
        id: "admin-pending-visits",
        severity: "warn",
        title: `${metrics.pendingAppointments} Pending Visit Appointment(s)`,
        description: "Visitation requests awaiting review.",
        route: "admin-visitation-appointments",
      });
    }
    return list;
  }, [pendingProfileUpdates, metrics.pendingAppointments]);

  return (
    <AdminLayout
      activeRoute={activeRoute}
      onSelectRoute={handleSelectRoute}
      pageTitle={routeMeta.pageTitle}
      breadcrumb={`Administrator / ${routeMeta.pageTitle}`}
      globalSearch={search}
      onGlobalSearchChange={(value) => {
        setSearch(value);
        setPage(1);
      }}
      notifications={adminNotifications}
      badges={{
        "admin-visitors-records": pendingProfileUpdates.length,
        "admin-visitation-appointments": metrics.pendingAppointments,
      }}
      user={effectiveUser}
      onLogout={handleLogoutClick}
      onRefresh={() => {
        loadAdminData();
        setRefreshSignal((s) => s + 1);
      }}
    >
      <div className="wbc-adm-root">
        <style>{`
          .wbc-adm-root {
            min-height: 0;
            background: transparent;
            color: #1f2430;
            font-family: "Poppins", system-ui, -apple-system, sans-serif;
          }

          .wbc-adm-root * {
            box-sizing: border-box;
          }

          .wbc-adm-main {
            width: 100%;
            max-width: none;
            margin: 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 16px;
          }

          .wbc-adm-banner {
            padding: 12px 16px;
            border-radius: 10px;
            font-size: 0.84rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
          }

          .wbc-adm-banner.error {
            background: #fde8e8;
            border: 1px solid #f5c2c2;
            color: #9b1c1c;
          }

          .wbc-adm-banner.ok {
            background: #e3f5ea;
            border: 1px solid #b5dfc6;
            color: #12582e;
          }

          .wbc-adm-kpis {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 14px;
          }

          .wbc-adm-kpi {
            background: #fff;
            border: 1px solid #dce1f2;
            border-left: 4px solid #1a237e;
            border-radius: 12px;
            padding: 16px;
          }

          .wbc-adm-kpi span {
            font-size: 0.78rem;
            color: #5e667a;
            font-weight: 600;
          }

          .wbc-adm-kpi strong {
            display: block;
            font-size: 1.55rem;
            color: #1a237e;
            margin-top: 4px;
          }

          .wbc-adm-card {
            background: #fff;
            border: 1px solid #dce1f2;
            border-radius: 12px;
            padding: 18px;
          }

          .wbc-adm-toolbar {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            margin-bottom: 14px;
          }

          .wbc-adm-filters {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            flex: 1;
          }

          .wbc-adm-input,
          .wbc-adm-select {
            padding: 8px 11px;
            border: 1px solid #dce1f2;
            border-radius: 8px;
            font-size: 0.83rem;
            background: #fff;
            color: #1f2430;
          }

          .wbc-adm-input {
            min-width: 220px;
            flex: 1;
            max-width: 340px;
          }

          .wbc-adm-btn {
            padding: 8px 14px;
            border-radius: 8px;
            border: 1px solid transparent;
            font-size: 0.8rem;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
          }

          .wbc-adm-btn:disabled {
            opacity: 0.55;
            cursor: not-allowed;
          }

          .wbc-adm-btn-primary {
            background: #1a237e;
            color: #fff;
          }

          .wbc-adm-btn-secondary {
            background: #e8eaf6;
            color: #1a237e;
            border-color: #c5cae9;
          }

          .wbc-adm-btn-danger {
            background: #c62828;
            color: #fff;
          }

          .wbc-adm-btn-ghost {
            background: transparent;
            color: #fff;
            border-color: rgba(255,255,255,0.35);
          }

          .wbc-adm-table-wrap {
            width: 100%;
            overflow-x: auto;
            border: 1px solid #dce1f2;
            border-radius: 10px;
          }

          .wbc-adm-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 0.82rem;
          }

          .wbc-adm-table th {
            background: #f0f3fc;
            color: #1a237e;
            text-align: left;
            padding: 10px 12px;
            border-bottom: 1px solid #dce1f2;
            white-space: nowrap;
          }

          .wbc-adm-table td {
            padding: 10px 12px;
            border-bottom: 1px solid #eef1fa;
            vertical-align: middle;
          }

          .wbc-adm-pill {
            display: inline-block;
            padding: 2px 9px;
            border-radius: 999px;
            font-size: 0.72rem;
            font-weight: 600;
            background: #e8eaf6;
            color: #1a237e;
          }

          .wbc-adm-pill.ok {
            background: #e3f5ea;
            color: #156937;
          }

          .wbc-adm-pill.warn {
            background: #fff4db;
            color: #8f5b00;
          }

          .wbc-adm-pill.bad {
            background: #fde8e8;
            color: #b71c1c;
          }

          .wbc-adm-actions {
            display: flex;
            gap: 6px;
            flex-wrap: wrap;
          }

          .wbc-adm-pager {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            margin-top: 12px;
            font-size: 0.8rem;
            color: #5e667a;
          }

          .wbc-adm-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(13, 20, 82, 0.55);
            display: grid;
            place-items: center;
            padding: 16px;
            z-index: 60;
          }

          .wbc-adm-modal {
            background: #fff;
            border-radius: 12px;
            width: 100%;
            max-width: 500px;
            max-height: 90vh;
            overflow-y: auto;
            padding: 20px;
            display: flex;
            flex-direction: column;
            gap: 12px;
          }

          .wbc-adm-field {
            display: flex;
            flex-direction: column;
            gap: 4px;
            font-size: 0.8rem;
            font-weight: 600;
            color: #1a237e;
          }

          .wbc-adm-field input,
          .wbc-adm-field select {
            padding: 8px 10px;
            border: 1px solid #dce1f2;
            border-radius: 8px;
            font-size: 0.84rem;
          }

          .wbc-adm-grid2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
          }

          @media (max-width: 640px) {
            .wbc-adm-main {
              padding: 12px;
            }

            .wbc-adm-grid2 {
              grid-template-columns: 1fr;
            }
          }
        `}</style>

        <main className="wbc-adm-main">
          {apiError && (
            <div className="wbc-adm-banner error">
              <span>{apiError}</span>

              <button
                type="button"
                className="wbc-adm-btn"
                onClick={() => setApiError("")}
              >
                Dismiss
              </button>
            </div>
          )}

          {bannerMsg && (
            <div className="wbc-adm-banner ok">
              <span>{bannerMsg}</span>

              <button
                type="button"
                className="wbc-adm-btn"
                onClick={() => setBannerMsg("")}
              >
                Dismiss
              </button>
            </div>
          )}

          {verifiedIdInfo && (
            <div className="wbc-adm-banner ok">
              <span>
                <strong>
                  Visitor #{verifiedIdInfo.visitorId} Verified ID:
                </strong>{" "}
                <code>{verifiedIdInfo.value}</code>
              </span>

              <button
                type="button"
                className="wbc-adm-btn wbc-adm-btn-secondary"
                onClick={() => setVerifiedIdInfo(null)}
              >
                Hide ID
              </button>
            </div>
          )}

          {activeTab === "users" ? (
            <UserManagement
              subView="users-list"
              currentUser={effectiveUser}
              globalSearch={search}
              refreshSignal={refreshSignal}
              onDataChanged={loadAdminData}
            />
          ) : activeTab === "visitors" ? (
            <VisitorManagement
              subView={visitorSubView}
              globalSearch={search}
              refreshSignal={refreshSignal}
              onDataChanged={loadAdminData}
            />
          ) : activeTab === "appointments" ? (
            <VisitationManagement
              subView="visitation-all"
              globalSearch={search}
              refreshSignal={refreshSignal}
              onDataChanged={loadAdminData}
            />
          ) : activeTab === "reports" ? (
            <ReportsAnalyticsDashboard roleTitle="Administrator" />
          ) : activeTab === "profile" ? (
            <EmployeeProfile
              embedded
              onProfileUpdated={(updatedSession) => setSessionUser(updatedSession)}
            />
          ) : loading ? (
            <div className="sa-card">
              <div className="sa-state-box">
                <div className="sa-spinner" />
                <h4>Loading operational records</h4>
                <span>Retrieving live data from WBC.api...</span>
              </div>
            </div>
          ) : activeTab === "overview" ? (
            <>
              <section className="wbc-adm-kpis">
                <div className="wbc-adm-kpi">
                  <span>Active Prisoners</span>
                  <strong>
                    {metrics.activePrisoners.toLocaleString()}
                  </strong>
                </div>

                <div className="wbc-adm-kpi">
                  <span>Total Cells</span>
                  <strong>{cells.length.toLocaleString()}</strong>
                </div>

                <div className="wbc-adm-kpi">
                  <span>Active Cell Assignments</span>
                  <strong>
                    {metrics.activeAssignments.toLocaleString()} /{" "}
                    {metrics.totalCapacity.toLocaleString()} (
                    {metrics.occupancyRate}%)
                  </strong>
                </div>

                <div className="wbc-adm-kpi">
                  <span>Active Separation Restrictions</span>
                  <strong>
                    {metrics.activeRestrictions.toLocaleString()}
                  </strong>
                </div>

                <div className="wbc-adm-kpi">
                  <span>Registered Visitors</span>
                  <strong>{visitors.length.toLocaleString()}</strong>
                </div>

                <div className="wbc-adm-kpi">
                  <span>Pending Visit Appointments</span>
                  <strong>
                    {metrics.pendingAppointments.toLocaleString()}
                  </strong>
                </div>
              </section>

              <section className="wbc-adm-card">
                <div className="wbc-adm-toolbar">
                  <strong>Pending Visit Appointments</strong>

                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-secondary"
                    onClick={() =>
                      handleSelectRoute(ADMIN_ROUTE_BY_TAB.appointments)
                    }
                  >
                    View All Appointments
                  </button>
                </div>

                <div className="wbc-adm-table-wrap">
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Visitor ID</th>
                        <th>Prisoner</th>
                        <th>Scheduled Date</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {metrics.pendingList.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            style={{
                              textAlign: "center",
                              color: "#5e667a",
                            }}
                          >
                            No pending visit appointments awaiting approval.
                          </td>
                        </tr>
                      ) : (
                        metrics.pendingList.slice(0, 8).map((ap) => {
                          const id = getVal(
                            ap,
                            "appointmentID",
                            "AppointmentID"
                          );

                          const pid = getVal(
                            ap,
                            "prisonerID",
                            "PrisonerID"
                          );

                          return (
                            <tr key={id}>
                              <td>#{id}</td>

                              <td>
                                Visitor #{getVal(ap, "visitorID", "VisitorID")}
                              </td>

                              <td>
                                #{pid}{" "}
                                {prisonerMap.get(pid)
                                  ? `— ${prisonerMap.get(pid)}`
                                  : ""}
                              </td>

                              <td>
                                {formatDate(
                                  getVal(
                                    ap,
                                    "appointmentDate",
                                    "AppointmentDate"
                                  )
                                )}{" "}
                                {getVal(ap, "startTime", "StartTime")
                                  ? `(${getVal(
                                      ap,
                                      "startTime",
                                      "StartTime"
                                    )} - ${getVal(
                                      ap,
                                      "endTime",
                                      "EndTime"
                                    )})`
                                  : ""}
                              </td>

                              <td>
                                <span className="wbc-adm-pill warn">
                                  Pending
                                </span>
                              </td>

                              <td>
                                <div className="wbc-adm-actions">
                                  <button
                                    type="button"
                                    className="wbc-adm-btn wbc-adm-btn-primary"
                                    disabled={mutating}
                                    onClick={() =>
                                      runMutation(
                                        () =>
                                          adminApi.approveAppointment(id),
                                        `Appointment #${id} approved.`
                                      )
                                    }
                                  >
                                    Approve
                                  </button>

                                  <button
                                    type="button"
                                    className="wbc-adm-btn wbc-adm-btn-danger"
                                    disabled={mutating}
                                    onClick={() => {
                                      setOverviewRejectId(id);
                                      setOverviewRejectReason("");
                                      setOverviewRejectError("");
                                    }}
                                  >
                                    Reject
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
              </section>
            </>
          ) : (
            <section className="wbc-adm-card">
              <div className="wbc-adm-toolbar">
                <div className="wbc-adm-filters">
                  <input
                    className="wbc-adm-input"
                    type="search"
                    placeholder={`Search ${activeTab}...`}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />

                  {activeTab === "prisoners" && (
                    <select
                      className="wbc-adm-select"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="Active">Active</option>
                      <option value="Released">Released</option>
                      <option value="Transferred">Transferred</option>
                    </select>
                  )}

                  {activeTab === "cells" && (
                    <select
                      className="wbc-adm-select"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">All Cell Statuses</option>
                      <option value="Available">Available</option>
                      <option value="Partially Occupied">
                        Partially Occupied
                      </option>
                      <option value="Full">Full</option>
                      <option value="Maintenance">Maintenance</option>
                    </select>
                  )}

                  {activeTab === "assignments" && (
                    <select
                      className="wbc-adm-select"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">All Assignments</option>
                      <option value="ACTIVE">Active Only</option>
                      <option value="RELEASED">Released Only</option>
                    </select>
                  )}

                  {activeTab === "restrictions" && (
                    <select
                      className="wbc-adm-select"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">All Restrictions</option>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  )}

                  {activeTab === "appointments" && (
                    <select
                      className="wbc-adm-select"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">All Appointments</option>
                      <option value="Pending">Pending</option>
                      <option value="Approved">Approved</option>
                      <option value="CheckedIn">Checked In</option>
                      <option value="CheckedOut">Checked Out</option>
                      <option value="Rejected">Rejected</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  )}
                </div>

                {activeTab === "prisoners" && (
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-primary"
                    onClick={() => setModalType("prisoner")}
                  >
                    + Add Prisoner
                  </button>
                )}

                {activeTab === "sentences" && (
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-primary"
                    onClick={() => setModalType("sentence")}
                  >
                    + Add Sentence
                  </button>
                )}

                {activeTab === "cells" && (
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-primary"
                    onClick={() => setModalType("cell")}
                  >
                    + Add Cell
                  </button>
                )}

                {activeTab === "assignments" && (
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-primary"
                    onClick={() => setModalType("assignment")}
                  >
                    + Assign Prisoner
                  </button>
                )}

                {activeTab === "restrictions" && (
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-primary"
                    onClick={() => setModalType("restriction")}
                  >
                    + Add Restriction
                  </button>
                )}
              </div>

              <div className="wbc-adm-table-wrap">
                {activeTab === "prisoners" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Full Name</th>
                        <th>Gender</th>
                        <th>Security</th>
                        <th>Legal Status</th>
                        <th>Admission Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((p) => {
                        const id = getVal(p, "prisonerID", "PrisonerID");
                        const status = String(
                          getVal(p, "status", "Status")
                        );

                        return (
                          <tr key={id}>
                            <td>#{id}</td>

                            <td>
                              <strong>
                                {getVal(p, "firstName", "FirstName")}{" "}
                                {getVal(p, "lastName", "LastName")}
                              </strong>
                            </td>

                            <td>{getVal(p, "gender", "Gender")}</td>

                            <td>
                              {getVal(
                                p,
                                "securityClassification",
                                "SecurityClassification"
                              )}
                            </td>

                            <td>{getVal(p, "legalStatus", "LegalStatus")}</td>

                            <td>
                              {formatDate(
                                getVal(p, "admissionDate", "AdmissionDate")
                              )}
                            </td>

                            <td>
                              <span
                                className={`wbc-adm-pill ${
                                  status === "Active" ? "ok" : "warn"
                                }`}
                              >
                                {status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "sentences" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>Sentence ID</th>
                        <th>Prisoner</th>
                        <th>Case Number</th>
                        <th>Offense</th>
                        <th>Years</th>
                        <th>Start Date</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((s) => {
                        const sid = getVal(s, "sentenceID", "SentenceID");
                        const pid = getVal(s, "prisonerID", "PrisonerID");

                        return (
                          <tr key={sid}>
                            <td>#{sid}</td>

                            <td>
                              #{pid}{" "}
                              {prisonerMap.get(pid)
                                ? `— ${prisonerMap.get(pid)}`
                                : ""}
                            </td>

                            <td>{getVal(s, "caseNumber", "CaseNumber")}</td>

                            <td>
                              {getVal(
                                s,
                                "offense",
                                "Offense",
                                "crimeDescription"
                              ) || "—"}
                            </td>

                            <td>
                              {getVal(
                                s,
                                "sentenceYears",
                                "SentenceYears",
                                "durationMonths"
                              ) || "—"}
                            </td>

                            <td>
                              {formatDate(
                                getVal(s, "startDate", "StartDate")
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "cells" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>Cell ID</th>
                        <th>Cell Number</th>
                        <th>Security Level</th>
                        <th>Type</th>
                        <th>Occupancy</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((c) => {
                        const cid = getVal(c, "cellID", "CellID");
                        const cap = Number(
                          getVal(c, "capacity", "Capacity") || 0
                        );
                        const occ = activeOccupancyByCell.get(cid) || 0;
                        const status = String(
                          getVal(c, "status", "Status")
                        );

                        return (
                          <tr key={cid}>
                            <td>#{cid}</td>

                            <td>
                              <strong>
                                {getVal(c, "cellNumber", "CellNumber")}
                              </strong>
                            </td>

                            <td>
                              {getVal(c, "securityLevel", "SecurityLevel")}
                            </td>

                            <td>{getVal(c, "cellType", "CellType")}</td>

                            <td>
                              {occ} / {cap}
                            </td>

                            <td>
                              <span
                                className={`wbc-adm-pill ${
                                  status === "Available"
                                    ? "ok"
                                    : status === "Full"
                                    ? "bad"
                                    : "warn"
                                }`}
                              >
                                {status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "assignments" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Prisoner</th>
                        <th>Cell</th>
                        <th>Assigned At</th>
                        <th>Released At</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((a) => {
                        const aid = getVal(a, "assignmentID", "AssignmentID");
                        const pid = getVal(a, "prisonerID", "PrisonerID");
                        const cid = getVal(a, "cellID", "CellID");
                        const released = getVal(a, "releasedAt", "ReleasedAt");

                        return (
                          <tr key={aid}>
                            <td>#{aid}</td>

                            <td>
                              #{pid}{" "}
                              {prisonerMap.get(pid)
                                ? `— ${prisonerMap.get(pid)}`
                                : ""}
                            </td>

                            <td>{cellMap.get(cid) || `Cell #${cid}`}</td>

                            <td>
                              {formatDateTime(
                                getVal(a, "assignedAt", "AssignedAt")
                              )}
                            </td>

                            <td>
                              {released ? (
                                formatDateTime(released)
                              ) : (
                                <span className="wbc-adm-pill ok">
                                  Active
                                </span>
                              )}
                            </td>

                            <td>
                              {!released && (
                                <button
                                  type="button"
                                  className="wbc-adm-btn wbc-adm-btn-secondary"
                                  disabled={mutating}
                                  onClick={() =>
                                    runMutation(
                                      () =>
                                        adminApi.releaseCellAssignment(aid, "Released via Administrator portal"),
                                      `Assignment #${aid} released.`
                                    )
                                  }
                                >
                                  Release
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "restrictions" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Prisoner 1</th>
                        <th>Prisoner 2</th>
                        <th>Reason</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((r) => {
                        const rid = getVal(
                          r,
                          "restrictionID",
                          "RestrictionID"
                        );

                        const p1 = getVal(r, "prisonerID1", "PrisonerID1");
                        const p2 = getVal(r, "prisonerID2", "PrisonerID2");

                        const active = Boolean(
                          getVal(r, "isActive", "IsActive")
                        );

                        return (
                          <tr key={rid}>
                            <td>#{rid}</td>

                            <td>
                              #{p1}{" "}
                              {prisonerMap.get(p1)
                                ? `— ${prisonerMap.get(p1)}`
                                : ""}
                            </td>

                            <td>
                              #{p2}{" "}
                              {prisonerMap.get(p2)
                                ? `— ${prisonerMap.get(p2)}`
                                : ""}
                            </td>

                            <td>
                              {getVal(r, "reason", "Reason") || "—"}
                            </td>

                            <td>
                              <span
                                className={`wbc-adm-pill ${
                                  active ? "bad" : "ok"
                                }`}
                              >
                                {active ? "Active" : "Inactive"}
                              </span>
                            </td>

                            <td>
                              <button
                                type="button"
                                className="wbc-adm-btn wbc-adm-btn-secondary"
                                disabled={mutating}
                                onClick={() =>
                                  runMutation(
                                    () =>
                                      adminApi.updateSeparationRestriction(
                                        rid,
                                        {
                                          reason:
                                            getVal(r, "reason", "Reason") ||
                                            "Updated by admin",
                                          isActive: !active,
                                        }
                                      ),
                                    `Restriction #${rid} updated.`
                                  )
                                }
                              >
                                {active ? "Deactivate" : "Reactivate"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "visitors" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>Visitor ID</th>
                        <th>Full Name</th>
                        <th>Contact</th>
                        <th>Relationship</th>
                        <th>ID Verification</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((v) => {
                        const vid = getVal(v, "visitorID", "VisitorID");

                        return (
                          <tr key={vid}>
                            <td>#{vid}</td>

                            <td>
                              <strong>
                                {getVal(v, "firstName", "FirstName")}{" "}
                                {getVal(v, "lastName", "LastName")}
                              </strong>
                            </td>

                            <td>
                              {getVal(
                                v,
                                "contactNumber",
                                "ContactNumber",
                                "phoneNumber",
                                "email"
                              ) || "—"}
                            </td>

                            <td>
                              {getVal(
                                v,
                                "relationship",
                                "Relationship",
                                "relationshipToPrisoner"
                              ) || "—"}
                            </td>

                            <td>
                              <button
                                type="button"
                                className="wbc-adm-btn wbc-adm-btn-secondary"
                                onClick={() => handleViewVisitorId(vid)}
                              >
                                View Decrypted ID
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {activeTab === "appointments" && (
                  <table className="wbc-adm-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Visitor ID</th>
                        <th>Prisoner</th>
                        <th>Date &amp; Time</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {pagedRows.map((ap) => {
                        const id = getVal(
                          ap,
                          "appointmentID",
                          "AppointmentID"
                        );

                        const pid = getVal(
                          ap,
                          "prisonerID",
                          "PrisonerID"
                        );

                        const status = String(
                          getVal(ap, "status", "Status")
                        );

                        return (
                          <tr key={id}>
                            <td>#{id}</td>

                            <td>
                              Visitor #{getVal(ap, "visitorID", "VisitorID")}
                            </td>

                            <td>
                              #{pid}{" "}
                              {prisonerMap.get(pid)
                                ? `— ${prisonerMap.get(pid)}`
                                : ""}
                            </td>

                            <td>
                              {formatDate(
                                getVal(
                                  ap,
                                  "appointmentDate",
                                  "AppointmentDate"
                                )
                              )}{" "}
                              {getVal(ap, "startTime", "StartTime")
                                ? `(${getVal(
                                    ap,
                                    "startTime",
                                    "StartTime"
                                  )} - ${getVal(
                                    ap,
                                    "endTime",
                                    "EndTime"
                                  )})`
                                : ""}
                            </td>

                            <td>
                              <span
                                className={`wbc-adm-pill ${
                                  status === "Approved" ||
                                  status === "CheckedOut"
                                    ? "ok"
                                    : status === "Pending" ||
                                      status === "CheckedIn"
                                    ? "warn"
                                    : "bad"
                                }`}
                              >
                                {status}
                              </span>
                            </td>

                            <td>
                              <div className="wbc-adm-actions">
                                {status === "Pending" && (
                                  <>
                                    <button
                                      type="button"
                                      className="wbc-adm-btn wbc-adm-btn-primary"
                                      disabled={mutating}
                                      onClick={() =>
                                        runMutation(
                                          () =>
                                            adminApi.approveAppointment(id),
                                          `Appointment #${id} approved.`
                                        )
                                      }
                                    >
                                      Approve
                                    </button>

                                    <button
                                      type="button"
                                      className="wbc-adm-btn wbc-adm-btn-danger"
                                      disabled={mutating}
                                      onClick={() =>
                                        runMutation(
                                          () =>
                                            adminApi.rejectAppointment(
                                              id,
                                              "Rejected by administrator"
                                            ),
                                          `Appointment #${id} rejected.`
                                        )
                                      }
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}

                                {status === "Approved" && (
                                  <>
                                    <button
                                      type="button"
                                      className="wbc-adm-btn wbc-adm-btn-primary"
                                      disabled={mutating}
                                      onClick={() =>
                                        runMutation(
                                          () =>
                                            adminApi.checkInAppointment(id),
                                          `Visitor checked in for #${id}.`
                                        )
                                      }
                                    >
                                      Check In
                                    </button>

                                    <button
                                      type="button"
                                      className="wbc-adm-btn wbc-adm-btn-secondary"
                                      disabled={mutating}
                                      onClick={() =>
                                        runMutation(
                                          () =>
                                            adminApi.cancelAppointment(id),
                                          `Appointment #${id} cancelled.`
                                        )
                                      }
                                    >
                                      Cancel
                                    </button>
                                  </>
                                )}

                                {status === "CheckedIn" && (
                                  <button
                                    type="button"
                                    className="wbc-adm-btn wbc-adm-btn-primary"
                                    disabled={mutating}
                                    onClick={() =>
                                      runMutation(
                                        () =>
                                          adminApi.checkOutAppointment(id),
                                        `Visitor checked out for #${id}.`
                                      )
                                    }
                                  >
                                    Check Out
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="wbc-adm-pager">
                <span>
                  Showing {pagedRows.length} of{" "}
                  {filteredRows.length.toLocaleString()} records
                </span>

                <div className="wbc-adm-actions">
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-secondary"
                    disabled={safePage <= 1}
                    onClick={() =>
                      setPage((p) => Math.max(1, p - 1))
                    }
                  >
                    Previous
                  </button>

                  <span>
                    Page {safePage} of {totalPages}
                  </span>

                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-secondary"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(totalPages, p + 1))
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Create Modals */}
        {modalType && (
          <div
            className="wbc-adm-backdrop"
            onClick={() => setModalType(null)}
          >
            <div
              className="wbc-adm-modal"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Add Prisoner */}
              {modalType === "prisoner" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();

                    runMutation(
                      () => adminApi.createPrisoner(prisonerForm),
                      "Prisoner record created."
                    );
                  }}
                >
                  <h3>Add Prisoner</h3>

                  <div className="wbc-adm-grid2">
                    <label className="wbc-adm-field">
                      First Name
                      <input
                        required
                        value={prisonerForm.firstName}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            firstName: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Last Name
                      <input
                        required
                        value={prisonerForm.lastName}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            lastName: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Date of Birth
                      <input
                        type="date"
                        required
                        value={prisonerForm.dateOfBirth}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            dateOfBirth: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Gender
                      <select
                        value={prisonerForm.gender}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            gender: e.target.value,
                          })
                        }
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </label>

                    <label className="wbc-adm-field">
                      Security Classification
                      <select
                        value={prisonerForm.securityClassification}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            securityClassification: e.target.value,
                          })
                        }
                      >
                        <option value="Minimum">Minimum</option>
                        <option value="Medium">Medium</option>
                        <option value="Maximum">Maximum</option>
                      </select>
                    </label>

                    <label className="wbc-adm-field">
                      Admission Date
                      <input
                        type="date"
                        required
                        value={prisonerForm.admissionDate}
                        onChange={(e) =>
                          setPrisonerForm({
                            ...prisonerForm,
                            admissionDate: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div
                    className="wbc-adm-actions"
                    style={{
                      marginTop: 14,
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="button"
                      className="wbc-adm-btn wbc-adm-btn-secondary"
                      onClick={() => setModalType(null)}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="wbc-adm-btn wbc-adm-btn-primary"
                      disabled={mutating}
                    >
                      Save Prisoner
                    </button>
                  </div>
                </form>
              )}

              {/* Add Sentence */}
              {modalType === "sentence" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();

                    runMutation(
                      () =>
                        adminApi.createSentence({
                          ...sentenceForm,
                          prisonerID: Number(sentenceForm.prisonerID),
                          sentenceYears: Number(
                            sentenceForm.sentenceYears
                          ),
                        }),
                      "Sentence record created."
                    );
                  }}
                >
                  <h3>Add Prisoner Sentence</h3>

                  <label className="wbc-adm-field">
                    Prisoner ID
                    <input
                      type="number"
                      required
                      value={sentenceForm.prisonerID}
                      onChange={(e) =>
                        setSentenceForm({
                          ...sentenceForm,
                          prisonerID: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="wbc-adm-field">
                    Case Number
                    <input
                      required
                      value={sentenceForm.caseNumber}
                      onChange={(e) =>
                        setSentenceForm({
                          ...sentenceForm,
                          caseNumber: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="wbc-adm-field">
                    Offense
                    <input
                      required
                      value={sentenceForm.offense}
                      onChange={(e) =>
                        setSentenceForm({
                          ...sentenceForm,
                          offense: e.target.value,
                        })
                      }
                    />
                  </label>

                  <div className="wbc-adm-grid2">
                    <label className="wbc-adm-field">
                      Duration (Years)
                      <input
                        type="number"
                        min="1"
                        required
                        value={sentenceForm.sentenceYears}
                        onChange={(e) =>
                          setSentenceForm({
                            ...sentenceForm,
                            sentenceYears: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Start Date
                      <input
                        type="date"
                        required
                        value={sentenceForm.startDate}
                        onChange={(e) =>
                          setSentenceForm({
                            ...sentenceForm,
                            startDate: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div
                    className="wbc-adm-actions"
                    style={{
                      marginTop: 14,
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="button"
                      className="wbc-adm-btn wbc-adm-btn-secondary"
                      onClick={() => setModalType(null)}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="wbc-adm-btn wbc-adm-btn-primary"
                      disabled={mutating}
                    >
                      Save Sentence
                    </button>
                  </div>
                </form>
              )}

              {/* Add Cell */}
              {modalType === "cell" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();

                    runMutation(
                      () =>
                        adminApi.createCell({
                          ...cellForm,
                          capacity: Number(cellForm.capacity),
                        }),
                      "Cell created."
                    );
                  }}
                >
                  <h3>Add Cell</h3>

                  <div className="wbc-adm-grid2">
                    <label className="wbc-adm-field">
                      Cell Number
                      <input
                        required
                        value={cellForm.cellNumber}
                        onChange={(e) =>
                          setCellForm({
                            ...cellForm,
                            cellNumber: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Capacity
                      <input
                        type="number"
                        min="1"
                        required
                        value={cellForm.capacity}
                        onChange={(e) =>
                          setCellForm({
                            ...cellForm,
                            capacity: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Security Level
                      <select
                        value={cellForm.securityLevel}
                        onChange={(e) =>
                          setCellForm({
                            ...cellForm,
                            securityLevel: e.target.value,
                          })
                        }
                      >
                        <option value="Minimum">Minimum</option>
                        <option value="Medium">Medium</option>
                        <option value="Maximum">Maximum</option>
                      </select>
                    </label>

                    <label className="wbc-adm-field">
                      Cell Type
                      <input
                        required
                        value={cellForm.cellType}
                        onChange={(e) =>
                          setCellForm({
                            ...cellForm,
                            cellType: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div
                    className="wbc-adm-actions"
                    style={{
                      marginTop: 14,
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="button"
                      className="wbc-adm-btn wbc-adm-btn-secondary"
                      onClick={() => setModalType(null)}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="wbc-adm-btn wbc-adm-btn-primary"
                      disabled={mutating}
                    >
                      Save Cell
                    </button>
                  </div>
                </form>
              )}

              {/* Assign Prisoner */}
              {modalType === "assignment" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();

                    runMutation(
                      () =>
                        adminApi.createCellAssignment({
                          prisonerID: Number(assignmentForm.prisonerID),
                          cellID: Number(assignmentForm.cellID),
                          remarks: assignmentForm.remarks,
                        }),
                      "Prisoner assigned to cell."
                    );
                  }}
                >
                  <h3>Assign Prisoner to Cell</h3>

                  <label className="wbc-adm-field">
                    Prisoner ID
                    <input
                      type="number"
                      required
                      value={assignmentForm.prisonerID}
                      onChange={(e) =>
                        setAssignmentForm({
                          ...assignmentForm,
                          prisonerID: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="wbc-adm-field">
                    Cell ID
                    <input
                      type="number"
                      required
                      value={assignmentForm.cellID}
                      onChange={(e) =>
                        setAssignmentForm({
                          ...assignmentForm,
                          cellID: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="wbc-adm-field">
                    Remarks
                    <input
                      value={assignmentForm.remarks}
                      onChange={(e) =>
                        setAssignmentForm({
                          ...assignmentForm,
                          remarks: e.target.value,
                        })
                      }
                    />
                  </label>

                  <div
                    className="wbc-adm-actions"
                    style={{
                      marginTop: 14,
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="button"
                      className="wbc-adm-btn wbc-adm-btn-secondary"
                      onClick={() => setModalType(null)}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="wbc-adm-btn wbc-adm-btn-primary"
                      disabled={mutating}
                    >
                      Assign
                    </button>
                  </div>
                </form>
              )}

              {/* Add Separation Restriction */}
              {modalType === "restriction" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();

                    runMutation(
                      () =>
                        adminApi.createSeparationRestriction({
                          prisonerID1: Number(
                            restrictionForm.prisonerID1
                          ),
                          prisonerID2: Number(
                            restrictionForm.prisonerID2
                          ),
                          reason: restrictionForm.reason,
                        }),
                      "Separation restriction created."
                    );
                  }}
                >
                  <h3>Add Separation Restriction</h3>

                  <div className="wbc-adm-grid2">
                    <label className="wbc-adm-field">
                      Prisoner ID 1
                      <input
                        type="number"
                        required
                        value={restrictionForm.prisonerID1}
                        onChange={(e) =>
                          setRestrictionForm({
                            ...restrictionForm,
                            prisonerID1: e.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="wbc-adm-field">
                      Prisoner ID 2
                      <input
                        type="number"
                        required
                        value={restrictionForm.prisonerID2}
                        onChange={(e) =>
                          setRestrictionForm({
                            ...restrictionForm,
                            prisonerID2: e.target.value,
                          })
                        }
                      />
                    </label>
                  </div>

                  <label className="wbc-adm-field">
                    Reason
                    <input
                      required
                      value={restrictionForm.reason}
                      onChange={(e) =>
                        setRestrictionForm({
                          ...restrictionForm,
                          reason: e.target.value,
                        })
                      }
                    />
                  </label>

                  <div
                    className="wbc-adm-actions"
                    style={{
                      marginTop: 14,
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="button"
                      className="wbc-adm-btn wbc-adm-btn-secondary"
                      onClick={() => setModalType(null)}
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      className="wbc-adm-btn wbc-adm-btn-primary"
                      disabled={mutating}
                    >
                      Save Restriction
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
        {/* Overview Reject Appointment Modal */}
        {overviewRejectId !== null && (
          <div
            className="wbc-adm-backdrop"
            onClick={() => setOverviewRejectId(null)}
          >
            <div
              className="wbc-adm-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const reason = overviewRejectReason.trim();
                  if (!reason) {
                    setOverviewRejectError("A rejection reason is required.");
                    return;
                  }
                  const targetId = overviewRejectId;
                  setOverviewRejectId(null);
                  await runMutation(
                    () => adminApi.rejectAppointment(targetId, reason),
                    `Appointment #${targetId} rejected.`
                  );
                }}
              >
                <h3>Reject Appointment #{overviewRejectId}</h3>
                <label className="wbc-adm-field">
                  Rejection Reason *
                  <textarea
                    rows={3}
                    required
                    style={{
                      padding: "8px 10px",
                      border: "1px solid #dce1f2",
                      borderRadius: 8,
                      fontSize: "0.84rem",
                      fontFamily: "inherit",
                    }}
                    value={overviewRejectReason}
                    onChange={(e) => {
                      setOverviewRejectReason(e.target.value);
                      if (overviewRejectError) setOverviewRejectError("");
                    }}
                    placeholder="Enter reason for rejecting this appointment..."
                  />
                </label>
                {overviewRejectError && (
                  <div className="wbc-adm-banner error" style={{ marginTop: 8 }}>
                    {overviewRejectError}
                  </div>
                )}
                <div
                  className="wbc-adm-actions"
                  style={{ marginTop: 14, justifyContent: "flex-end" }}
                >
                  <button
                    type="button"
                    className="wbc-adm-btn wbc-adm-btn-secondary"
                    onClick={() => setOverviewRejectId(null)}
                    disabled={mutating}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="wbc-adm-btn wbc-adm-btn-danger"
                    disabled={mutating}
                  >
                    {mutating ? "Rejecting..." : "Confirm Rejection"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
