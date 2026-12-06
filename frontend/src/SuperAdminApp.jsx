import React, { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound, Landmark, Lock, ShieldAlert } from "lucide-react";
import SuperAdminLayout from "./layouts/SuperAdminLayout";
import { SUPERADMIN_NAV_SECTIONS } from "./components/superadmin/AdminSidebar";
import { LoadingSpinner } from "./components/superadmin/SuperAdminUI";
import { useSuperAdminAuth } from "./hooks/useSuperAdminAuth";
import { parseJwtPayload, setStoredSession, unwrapList, wbcApi } from "./services/wbcApi";

import Dashboard from "./pages/superadmin/Dashboard";
import UserManagement from "./pages/superadmin/UserManagement";
import RoleManagement from "./pages/superadmin/RoleManagement";
import PrisonerManagement from "./pages/superadmin/PrisonerManagement";
import CellManagement from "./pages/superadmin/CellManagement";
import CellAiRecommendations from "./pages/superadmin/CellAiRecommendations";
import SeparationManagement from "./pages/superadmin/SeparationManagement";
import VisitorManagement from "./pages/superadmin/VisitorManagement";
import VisitationManagement from "./pages/superadmin/VisitationManagement";
import Analytics from "./pages/superadmin/Analytics";
import WarehouseBI from "./pages/superadmin/WarehouseBI";
import AuditLogs from "./pages/superadmin/AuditLogs";
import SystemMonitoring from "./pages/superadmin/SystemMonitoring";

import "./styles/superadmin.css";

function getRouteMeta(routeKey) {
  for (const section of SUPERADMIN_NAV_SECTIONS) {
    const found = section.items.find((item) => item.key === routeKey);
    if (found) {
      return {
        sectionTitle: section.title,
        pageTitle: found.label,
      };
    }
  }
  return {
    sectionTitle: "A. Dashboard",
    pageTitle: "Overview",
  };
}

function SuperAdminLoginGate({ initialError, onAuthenticated }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialError || "");

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Enter your Super Admin email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await wbcApi.auth.login({
        email: email.trim(),
        username: email.trim(),
        password,
      });

      const token = res?.token || res?.accessToken || res?.jwt || (typeof res === "string" ? res : "");
      if (!token) {
        throw new Error("Authentication response did not contain a valid JWT token.");
      }

      const claims = parseJwtPayload(token);
      setStoredSession(token, res?.user || claims, remember);
      await onAuthenticated();
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sa-auth-shell">
      <div className="sa-auth-card">
        <div className="sa-auth-brand">
          <div className="sa-brand-logo">
            <Landmark size={26} />
          </div>
          <div>
            <strong>W.B.C SYSTEM</strong>
            <span>Super Admin Institutional Portal</span>
          </div>
        </div>

        <h2>Restricted Administrative Sign-In</h2>
        <p className="sa-muted">
          Authenticate with a <strong>Super Admin</strong> account issued by the WBC backend.
        </p>

        {error && (
          <div className="sa-form-error" role="alert">
            <ShieldAlert size={16} /> <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="sa-form">
          <label className="sa-field">
            <span>Institutional Email *</span>
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="superadmin@wbc.gov"
            />
          </label>

          <label className="sa-field">
            <span>Password *</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </label>

          <label className="sa-checkbox-field">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            <span>Persist session in local storage</span>
          </label>

          <button type="submit" className="sa-btn sa-btn-primary sa-btn-block" disabled={submitting}>
            <KeyRound size={16} /> {submitting ? "Verifying Credentials..." : "Sign In to Super Admin"}
          </button>
        </form>

        <div className="sa-auth-footer">
          <button
            type="button"
            className="sa-btn sa-btn-ghost"
            onClick={() => {
              window.location.hash = "";
            }}
          >
            ← Return to Main Portal
          </button>
          <span className="sa-muted-xs">
            <Lock size={12} /> Protected by JWT & RBAC
          </span>
        </div>
      </div>
    </div>
  );
}

export default function SuperAdminApp() {
  const { loading, authenticated, authorized, user, error, refreshAuth, logout } = useSuperAdminAuth();
  const [activeRoute, setActiveRoute] = useState("dashboard-overview");
  const [globalSearch, setGlobalSearch] = useState("");
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [alerts, setAlerts] = useState({
    pendingVisits: 0,
    cellConflicts: 0,
    pendingProfileUpdates: 0,
    profileUpdateItems: [],
  });

  // Load operational alert counts for sidebar badges and topbar notifications
  const loadOperationalAlerts = useCallback(async () => {
    if (!authorized) return;
    try {
      const [visitsRes, rulesRes, assignRes, profileUpdatesRes] = await Promise.allSettled([
        wbcApi.visitAppointments.getAll(),
        wbcApi.separationRestrictions.getAll({ active: true }),
        wbcApi.cellAssignments.getAll({ active: true }),
        wbcApi.visitors.getProfileUpdateRequests("Pending"),
      ]);

      const visits = visitsRes.status === "fulfilled" ? unwrapList(visitsRes.value) : [];
      const rules = rulesRes.status === "fulfilled" ? unwrapList(rulesRes.value) : [];
      const assignments = assignRes.status === "fulfilled" ? unwrapList(assignRes.value) : [];
      const profileUpdateItems =
        profileUpdatesRes.status === "fulfilled" && Array.isArray(profileUpdatesRes.value)
          ? profileUpdatesRes.value
          : [];

      const pendingVisits = visits.filter(
        (v) => String(v.status || "").toLowerCase() === "pending"
      ).length;

      const activeCellByPrisoner = new Map();
      assignments
        .filter((a) => !a.releasedAt && !a.ReleasedAt)
        .forEach((a) => {
          activeCellByPrisoner.set(a.prisonerID ?? a.prisonerId, a.cellID ?? a.cellId);
        });

      const cellConflicts = rules.filter((r) => {
        const active = r.isActive === true || String(r.status || "").toLowerCase() === "active";
        if (!active) return false;
        const c1 = activeCellByPrisoner.get(r.prisonerID1 ?? r.prisonerId1);
        const c2 = activeCellByPrisoner.get(r.prisonerID2 ?? r.prisonerId2);
        return c1 !== undefined && c1 === c2;
      }).length;

      setAlerts({
        pendingVisits,
        cellConflicts,
        pendingProfileUpdates: profileUpdateItems.length,
        profileUpdateItems,
      });
    } catch {
      // Non-blocking badge refresh
    }
  }, [authorized]);

  useEffect(() => {
    loadOperationalAlerts();
  }, [loadOperationalAlerts, refreshSignal]);

  const notifications = useMemo(() => {
    const list = [];
    // Prioritize pending visitor profile update approvals
    (alerts.profileUpdateItems || []).forEach((req) => {
      const fields = (req.changedFields || []).map((f) => f.label).join(", ");
      list.push({
        id: `profile-req-${req.requestId}`,
        severity: "warn",
        title: `Profile Update: ${req.visitorName} (Visitor #${req.visitorID})`,
        description: `Pending approval${fields ? `: ${fields}` : ""}.`,
        route: "visitors-approvals",
      });
    });
    if (alerts.cellConflicts > 0) {
      list.push({
        id: "cell-conflicts",
        severity: "danger",
        title: `${alerts.cellConflicts} Active Separation Conflict(s)`,
        description: "Restricted prisoners are currently assigned to the same cell.",
        route: "separation-conflicts",
      });
    }
    if (alerts.pendingVisits > 0) {
      list.push({
        id: "pending-visits",
        severity: "warn",
        title: `${alerts.pendingVisits} Pending Visit Appointment(s)`,
        description: "Visitation requests awaiting administrative approval.",
        route: "visitation-pending",
      });
    }
    return list;
  }, [alerts]);

  const badges = useMemo(
    () => ({
      "visitors-approvals": alerts.pendingProfileUpdates,
      "visitation-pending": alerts.pendingVisits,
      "separation-conflicts": alerts.cellConflicts,
    }),
    [alerts]
  );

  if (loading) {
    return (
      <div className="sa-auth-shell">
        <LoadingSpinner label="Verifying Super Admin JWT & RBAC authorization..." />
      </div>
    );
  }

  if (!authenticated || !authorized) {
    return <SuperAdminLoginGate initialError={error} onAuthenticated={refreshAuth} />;
  }

  const meta = getRouteMeta(activeRoute);

  const handleSelectRoute = (nextRoute) => {
    setActiveRoute(nextRoute);
    setGlobalSearch("");
  };

  const renderPage = () => {
    if (activeRoute.startsWith("dashboard-")) {
      return (
        <Dashboard
          subView={activeRoute}
          onNavigate={handleSelectRoute}
          refreshSignal={refreshSignal}
        />
      );
    }
    if (activeRoute.startsWith("users-")) {
      return (
        <UserManagement
          subView={activeRoute}
          currentUser={user}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
          onDataChanged={() => setRefreshSignal((s) => s + 1)}
        />
      );
    }
    if (activeRoute.startsWith("roles-")) {
      return <RoleManagement refreshSignal={refreshSignal} />;
    }
    if (activeRoute.startsWith("prisoners-")) {
      return (
        <PrisonerManagement
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
        />
      );
    }
    if (activeRoute === "cells-ai") {
      return (
        <CellAiRecommendations
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
        />
      );
    }
    if (activeRoute.startsWith("cells-")) {
      return (
        <CellManagement
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
        />
      );
    }
    if (activeRoute.startsWith("separation-")) {
      return (
        <SeparationManagement
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
        />
      );
    }
    if (activeRoute.startsWith("visitors-")) {
      return (
        <VisitorManagement
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
          onDataChanged={() => setRefreshSignal((s) => s + 1)}
        />
      );
    }
    if (activeRoute.startsWith("visitation-")) {
      return (
        <VisitationManagement
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
          onDataChanged={() => setRefreshSignal((s) => s + 1)}
        />
      );
    }
    if (activeRoute === "analytics-warehouse") {
      return <WarehouseBI refreshSignal={refreshSignal} />;
    }
    if (activeRoute.startsWith("analytics-")) {
      return <Analytics subView={activeRoute} refreshSignal={refreshSignal} />;
    }
    if (activeRoute === "system-audit" || activeRoute === "system-security") {
      return (
        <AuditLogs
          subView={activeRoute}
          globalSearch={globalSearch}
          refreshSignal={refreshSignal}
        />
      );
    }
    return (
      <SystemMonitoring
        subView={activeRoute}
        currentUser={user}
        refreshSignal={refreshSignal}
      />
    );
  };

  return (
    <SuperAdminLayout
      activeRoute={activeRoute}
      onSelectRoute={handleSelectRoute}
      pageTitle={meta.pageTitle}
      breadcrumb={`${meta.sectionTitle} / ${meta.pageTitle}`}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      notifications={notifications}
      badges={badges}
      user={user}
      onLogout={logout}
      onRefresh={() => setRefreshSignal((s) => s + 1)}
    >
      {renderPage()}
    </SuperAdminLayout>
  );
}