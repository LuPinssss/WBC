import { lazy, Suspense, useEffect, useState } from "react";
import HeroPanel from "./components/HeroPanel";
import AuthTabs from "./components/AuthTabs";
import LoginForm from "./components/LoginForm";
import SignupForm from "./components/SignupForm";
import ThemeToggle from "./components/ThemeToggle";
import useAuthMode from "./hooks/useAuthMode";
import useTheme from "./hooks/useTheme";
import VisitorApp from "./visitor/VisitorApp";

const AdminApp = lazy(() => import("./AdminApp.jsx"));
const EmployeeApp = lazy(() => import("./employee/EmployeeApp.jsx"));
const SuperAdminApp = lazy(() => import("./SuperAdminApp.jsx"));

export default function App() {
  const [mode, setMode] = useAuthMode();
  const [theme, toggleTheme] = useTheme();
  const [isAdmin, setIsAdmin] = useState(window.location.hash === "#/admin");
  const [isSuperAdmin, setIsSuperAdmin] = useState(window.location.hash === "#/superadmin");
  const [visitorUser, setVisitorUser] = useState(null);

  useEffect(() => {
    const onHash = () => {
      setIsAdmin(window.location.hash === "#/admin");
      setIsSuperAdmin(window.location.hash === "#/superadmin");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (window.location.pathname.startsWith("/employee")) {
    return (
      <Suspense fallback={<div>Loading Employee Dashboard...</div>}>
        <EmployeeApp theme={theme} onToggleTheme={toggleTheme} />
      </Suspense>
    );
  }

  if (isSuperAdmin) {
    return (
      <Suspense fallback={<div style={{ padding: 24 }}>Loading Super Admin Console...</div>}>
        <SuperAdminApp />
      </Suspense>
    );
  }

  if (isAdmin) {
    return (
      <Suspense fallback={null}>
        <AdminApp />
      </Suspense>
    );
  }

  if (visitorUser) {
    return (
      <VisitorApp
        currentUser={visitorUser}
        onLogout={() => setVisitorUser(null)}
      />
    );
  }

  const handleLoginSuccess = (userData) => {
    const role = String(userData?.role || "").toLowerCase();
    if (role === "super admin") {
      window.location.hash = "#/superadmin";
      setIsSuperAdmin(true);
      return;
    }
    if (role === "administrator") {
      window.location.hash = "#/admin";
      setIsAdmin(true);
      return;
    }
    if (role === "personnel") {
      window.location.pathname = "/employee";
      return;
    }
    setVisitorUser(userData);
  };

  return (
    <div className="shell">
      <HeroPanel />
      <main className="panel">
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
        <div className="box">
          <AuthTabs mode={mode} onChange={setMode} />
          <div className="pane" key={mode}>
            {mode === "login" ? (
              <LoginForm
                onSwitchMode={setMode}
                onSuccess={handleLoginSuccess}
              />
            ) : (
              <SignupForm
                onSwitchMode={setMode}
                onSuccess={(userData) => setVisitorUser(userData)}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}