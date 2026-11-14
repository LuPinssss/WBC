import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { PanelLeft, Sun, Moon } from "lucide-react";
import { EMPLOYEE_NAV_ITEMS } from "../constants/navigation";
import { usePrisoners } from "../data/PrisonerContext";

const THEME_STORAGE_KEY = "wbc_employee_theme";

export default function EmployeeLayout({ theme: externalTheme, onToggleTheme }) {
  const { currentOfficer } = usePrisoners();
  const [collapsed, setCollapsed] = useState(false);
  const [internalTheme, setInternalTheme] = useState(() => {
    try {
      return (
        localStorage.getItem(THEME_STORAGE_KEY) ||
        document.documentElement.getAttribute("data-theme") ||
        "light"
      );
    } catch {
      return "light";
    }
  });

  const activeTheme = externalTheme || internalTheme;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", activeTheme);
    document.body.setAttribute("data-theme", activeTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, activeTheme);
    } catch {
      // ignore storage errors
    }
  }, [activeTheme]);

  function handleThemeToggle() {
    if (typeof onToggleTheme === "function") {
      onToggleTheme();
    } else {
      setInternalTheme((prev) => (prev === "dark" ? "light" : "dark"));
    }
  }

  const initials = currentOfficer
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  return (
    <div
      data-theme={activeTheme}
      className={`employee-app ${collapsed ? "is-collapsed" : ""}`}
    >
      <aside className="e-sidebar" aria-label="Employee navigation">
        <div className="e-brand">
          <span className="e-brand-full">
            W.B.C
            <small>Employee Portal</small>
          </span>
          <span className="e-brand-mini" aria-hidden="true">
            WBC
          </span>
        </div>

        <ul className="e-nav">
          {EMPLOYEE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <NavLink
                  to={item.to}
                  title={item.label}
                  className={({ isActive }) =>
                    `e-nav-link ${isActive ? "is-active" : ""}`
                  }
                >
                  <Icon size={20} aria-hidden="true" />
                  <span className="e-label">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="e-shell">
        <header className="e-topbar">
          <button
            type="button"
            className="e-icon-btn"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
          >
            <PanelLeft size={20} />
          </button>

          <div className="e-topbar-right">
            <button
              type="button"
              className="e-icon-btn"
              aria-label={`Switch to ${activeTheme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${activeTheme === "dark" ? "light" : "dark"} mode`}
              onClick={handleThemeToggle}
            >
              {activeTheme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            </button>

            <div className="e-profile">
              <span className="e-avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="e-profile-name">{currentOfficer}</span>
            </div>
          </div>
        </header>

        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}