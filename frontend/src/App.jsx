import { lazy, Suspense, useEffect, useState } from "react";
import HeroPanel from "./components/HeroPanel";
import AuthTabs from "./components/AuthTabs";
import LoginForm from "./components/LoginForm";
import SignupForm from "./components/SignupForm";
import ThemeToggle from "./components/ThemeToggle";
import useAuthMode from "./hooks/useAuthMode";
import useTheme from "./hooks/useTheme";
import VisitorApp from './visitor/VisitorApp';

const AdminApp = lazy(() => import("./AdminApp.jsx"));
const EmployeeApp = lazy(() => import("./employee/EmployeeApp.jsx"));

export default function App() {
  const [mode, setMode] = useAuthMode();
  const [theme, toggleTheme] = useTheme();
  const [isAdmin, setIsAdmin] = useState(window.location.hash === "#/admin");
  const [visitorUser, setVisitorUser] = useState(null); // <-- Add state for logged-in/signed-up visitor

  useEffect(() => {
    const onHash = () => setIsAdmin(window.location.hash === "#/admin");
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
                onSuccess={(userData) => setVisitorUser(userData)}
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