import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, Sun, Moon } from "lucide-react";
import { EMPLOYEE_NAV_ITEMS } from "../constants/navigation";

export default function EmployeeLayout({ theme, onToggleTheme }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`employee-app${collapsed ? " is-collapsed" : ""}`}>
      <aside className="e-sidebar">
        <div className="e-brand">
          <span>WBC</span>
          <small className="e-label">Employee Portal</small>
        </div>

        <nav aria-label="Employee navigation">
          <ul className="e-nav">
            {EMPLOYEE_NAV_ITEMS.map(({ id, label, to, icon: Icon }) => (
              <li key={id}>
                <NavLink
                  to={to}
                  title={label}
                  className={({ isActive }) => `e-nav-link${isActive ? " is-active" : ""}`}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span className="e-label">{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="e-shell">
        <header className="e-topbar">
          <button
            type="button"
            className="e-icon-btn"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>

          <div className="e-topbar-right">
            <button
              type="button"
              className="e-icon-btn"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <div className="e-profile">
              <span className="e-avatar" aria-hidden="true">FO</span>
              <span className="e-profile-name">Facility Officer</span>
            </div>
          </div>
        </header>

        <main className="e-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}