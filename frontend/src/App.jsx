
import { lazy, Suspense, useEffect, useState } from "react";
import HeroPanel from "./components/HeroPanel";
import AuthTabs from "./components/AuthTabs";
import LoginForm from "./components/LoginForm";
import SignupForm from "./components/SignupForm";
import ThemeToggle from "./components/ThemeToggle";
import useAuthMode from "./hooks/useAuthMode";
import useTheme from "./hooks/useTheme";
import { getAuthSession, setAuthSession } from "./api/client";
import { isTokenExpired } from "./services/wbcApi";
import VisitorApp from "./visitor/VisitorApp";

const AdminApp = lazy(() => import("./AdminApp.jsx"));
const EmployeeApp = lazy(() => import("./employee/EmployeeApp.jsx"));
const SuperAdminApp = lazy(() => import("./SuperAdminApp.jsx"));

function normalizeRole(rawRole) {
  return String(rawRole || "").trim().toLowerCase();
}

function buildSession(userData, existingSession) {
  const base =
    existingSession && typeof existingSession === "object"
      ? existingSession
      : {};

  const raw = userData && typeof userData === "object" ? userData : {};

  const firstName =
    raw.firstName ?? raw.FirstName ?? base.firstName ?? "";

  const lastName =
    raw.lastName ?? raw.LastName ?? base.lastName ?? "";

  const fullName =
    raw.fullName ||
    raw.name ||
    `${firstName} ${lastName}`.trim() ||
    base.fullName ||
    "";

  return {
    ...base,
    ...raw,
    userID: raw.userID ?? raw.UserID ?? base.userID ?? null,
    visitorID: raw.visitorID ?? raw.VisitorID ?? base.visitorID ?? null,
    firstName,
    lastName,
    fullName,
    email: raw.email ?? raw.Email ?? base.email ?? "",
    phone:
      raw.contactNumber ??
      raw.ContactNumber ??
      raw.phone ??
      base.phone ??
      "",
    role: raw.role ?? raw.Role ?? base.role ?? "",
    token: raw.token ?? raw.Token ?? base.token ?? "",
  };
}

export default function App() {
  const [mode, setMode] = useAuthMode();
  const [theme, toggleTheme] = useTheme();

  const [hash, setHash] = useState(window.location.hash);

  const [authUser, setAuthUser] = useState(() => {
    const saved = getAuthSession();
    return saved?.token ? saved : null;
  });

  const [visitorUser, setVisitorUser] = useState(null);

  useEffect(() => {
    const onHashChange = () => {
      setHash(window.location.hash);
    };

    window.addEventListener("hashchange", onHashChange);

    return () => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  const role = normalizeRole(authUser?.role);

  const isEmployeePath =
    window.location.pathname.startsWith("/employee");

  const isAdminHash = hash === "#/admin";
  const isSuperAdminHash = hash === "#/superadmin";

  // 1. Employee portal (protected: requires valid non-visitor token)
  if (isEmployeePath) {
    const hasValidEmployeeSession =
      Boolean(authUser?.token) &&
      !isTokenExpired(authUser.token) &&
      role !== "visitor";

    if (!hasValidEmployeeSession) {
      if (authUser?.token && isTokenExpired(authUser.token)) {
        setAuthSession(null);
      }
      window.history.replaceState({}, "", "/");
    } else {
      return (
        <Suspense fallback={<div>Loading Employee Dashboard...</div>}>
          <EmployeeApp
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      );
    }
  }

  // 2. Super Admin portal
  if (isSuperAdminHash && authUser?.token && role === "super admin") {
    return (
      <Suspense
        fallback={
          <div style={{ padding: 24 }}>
            Loading Super Admin Console...
          </div>
        }
      >
        <SuperAdminApp />
      </Suspense>
    );
  }

  // 3. Administrator portal
  if (
    isAdminHash &&
    authUser?.token &&
    role === "administrator"
  ) {
    return (
      <Suspense fallback={null}>
        <AdminApp />
      </Suspense>
    );
  }

  // 4. Visitor portal
  if (authUser?.token && role === "visitor") {
    return (
      <VisitorApp
        currentUser={authUser}
        onLogout={() => {
          setAuthSession(null);
          setAuthUser(null);
          setVisitorUser(null);
          window.location.hash = "";
        }}
      />
    );
  }

  const handleAuthSuccess = (userData) => {
    const session = buildSession(userData, getAuthSession());
    const nextRole = normalizeRole(session.role);

    if (!session.token || !nextRole) {
      console.error("Login response is missing a token or role.");
      return;
    }

    setAuthSession(session);
    setAuthUser(session);

    if (nextRole === "visitor") {
      setVisitorUser(session);

      if (window.location.hash) {
        window.location.hash = "";
      }

      if (window.location.pathname.startsWith("/employee")) {
        window.history.replaceState({}, "", "/");
      }

      return;
    }

    if (nextRole === "personnel") {
      if (window.location.hash) {
        window.location.hash = "";
      }

      window.location.assign("/employee/home");
      return;
    }

    if (nextRole === "administrator") {
      if (window.location.pathname.startsWith("/employee")) {
        window.history.replaceState({}, "", "/");
      }

      window.location.hash = "#/admin";
      setHash("#/admin");
      return;
    }

    if (nextRole === "super admin") {
      if (window.location.pathname.startsWith("/employee")) {
        window.history.replaceState({}, "", "/");
      }

      window.location.hash = "#/superadmin";
      setHash("#/superadmin");
      return;
    }

    setAuthSession(null);
    setAuthUser(null);
    console.error("Unsupported account role:", nextRole);
  };

  return (
    <div className="shell">
      <HeroPanel />

      <main className="panel">
        <ThemeToggle
          theme={theme}
          onToggle={toggleTheme}
        />

        <div className="box">
          <AuthTabs
            mode={mode}
            onChange={setMode}
          />

          <div className="pane" key={mode}>
            {mode === "login" ? (
              <LoginForm
                onSwitchMode={setMode}
                onSuccess={handleAuthSuccess}
              />
            ) : (
              <SignupForm
                onSwitchMode={setMode}
                onSuccess={handleAuthSuccess}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
