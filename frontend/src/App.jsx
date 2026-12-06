
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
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

// Where each role belongs once it is logged in.
const PORTAL_HASH = {
  administrator: "#/admin",
  "super admin": "#/superadmin",
};

function readValidSession() {
  const saved = getAuthSession();

  if (!saved?.token) return null;

  if (isTokenExpired(saved.token)) {
    setAuthSession(null);
    return null;
  }

  return saved;
}

/**
 * Returns where a logged-in user should be sent when they land on a page
 * that is not their portal (for example the login screen after pressing
 * the browser Back button). Returns null when no redirect is needed.
 */
function getPortalRedirect(role, pathname, hash) {
  const onEmployeePath = pathname.startsWith("/employee");

  if (role === "personnel") {
    return onEmployeePath ? null : { type: "page", url: "/employee/home" };
  }

  if (PORTAL_HASH[role]) {
    // Admins may still open the /employee pages directly; leave those alone.
    if (onEmployeePath) return null;

    const target = PORTAL_HASH[role];
    return hash === target ? null : { type: "hash", url: `/${target}` };
  }

  if (role === "visitor") {
    // The visitor portal renders at "/" with no hash.
    return !onEmployeePath && !hash ? null : { type: "hash", url: "/" };
  }

  return null;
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

  const [authUser, setAuthUser] = useState(readValidSession);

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

  // When the browser restores this page from its back/forward cache,
  // re-read the session so a stale login screen is never shown.
  useEffect(() => {
    const onPageShow = (event) => {
      if (event.persisted) {
        setAuthUser(readValidSession());
        setHash(window.location.hash);
      }
    };

    window.addEventListener("pageshow", onPageShow);

    return () => {
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const role = normalizeRole(authUser?.role);

  // Only redirect while the stored session is still the live one. If a
  // portal cleared it (logout, 401, expiry) the user must see the login page.
  const storedToken = getAuthSession()?.token;
  const hasLiveSession =
    Boolean(authUser?.token) &&
    storedToken === authUser.token &&
    !isTokenExpired(authUser.token);

  const portalRedirect = hasLiveSession
    ? getPortalRedirect(role, window.location.pathname, hash)
    : null;

  // Logged-in users never see the login screen: if Back (or a typed URL)
  // lands them there, swap the current history entry for their portal.
  // replace/replaceState keeps the login page out of the history stack.
  const redirectType = portalRedirect?.type;
  const redirectUrl = portalRedirect?.url;

  useLayoutEffect(() => {
    if (!redirectUrl) return;

    if (redirectType === "page") {
      window.location.replace(redirectUrl);
      return;
    }

    window.history.replaceState(null, "", redirectUrl);
    // replaceState does not fire "hashchange", so announce it ourselves;
    // the hashchange listener above then updates `hash`.
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }, [redirectType, redirectUrl]);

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
          window.history.replaceState(null, "", "/");
          setHash("");
        }}
      />
    );
  }

  // A logged-in user is being moved to their portal; render nothing
  // instead of flashing the login screen.
  if (portalRedirect) {
    return null;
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

    // Every redirect below REPLACES the login entry in the browser history
    // instead of adding a new one, so pressing Back after logging in does
    // not return to the login screen.
    if (nextRole === "visitor") {
      setVisitorUser(session);
      window.history.replaceState(null, "", "/");
      setHash("");
      return;
    }

    if (nextRole === "personnel") {
      window.location.replace("/employee/home");
      return;
    }

    if (PORTAL_HASH[nextRole]) {
      window.history.replaceState(null, "", `/${PORTAL_HASH[nextRole]}`);
      setHash(PORTAL_HASH[nextRole]);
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
 