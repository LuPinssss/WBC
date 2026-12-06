import { useEffect, useRef, useState } from "react";
import { NavLink, Link, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  PanelLeft,
  Sun,
  Moon,
  Search,
  ChevronDown,
  UserCircle,
  Camera,
  Building2,
  ArrowUpRight,
  X,
  LogOut,
} from "lucide-react";
import { EMPLOYEE_NAV_ITEMS } from "../constants/navigation";
import { usePrisoners } from "../data/PrisonerContext";
import { useVisitors } from "../data/VisitorContext";
import { clearStoredSession } from "../../services/wbcApi";
import { getAuthSession } from "../data/apiClient";

const THEME_STORAGE_KEY = "wbc_employee_theme";

/* ---------- Global search (prisoners + cells with inline popup) ---------- */
function GlobalSearch() {
  const { prisoners, cells } = usePrisoners();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [previewPrisonerId, setPreviewPrisonerId] = useState(null);
  const [previewCellId, setPreviewCellId] = useState(null);
  const wrapRef = useRef(null);

  useEffect(() => {
    function onDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const previewPrisoner =
    prisoners.find((p) => p.id === previewPrisonerId) || null;
  const previewCell = cells.find((c) => c.id === previewCellId) || null;

  const q = query.trim().toLowerCase();
  const prisonerHits = q
    ? prisoners
        .filter((p) =>
          `${p.firstName} ${p.lastName} ${p.id} ${p.caseNumber}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 5)
    : [];
  const cellHits = q
    ? cells
        .filter(
          (c) =>
            !c.isTempHolding && `${c.id} ${c.name}`.toLowerCase().includes(q)
        )
        .slice(0, 3)
    : [];
  const hasHits = prisonerHits.length > 0 || cellHits.length > 0;

  function openPrisonerPopup(pid) {
    setPreviewPrisonerId(pid);
    setPreviewCellId(null);
    setQuery("");
    setOpen(false);
  }

  function openCellPopup(cid) {
    setPreviewCellId(cid);
    setPreviewPrisonerId(null);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(e) {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "Enter") {
      if (prisonerHits[0]) openPrisonerPopup(prisonerHits[0].id);
      else if (cellHits[0]) openCellPopup(cellHits[0].id);
    }
  }

  return (
    <>
      <div className="e-global-search e-combo-wrap" ref={wrapRef}>
        <Search size={16} className="e-global-search-icon" aria-hidden="true" />
        <input
          className="e-input"
          type="search"
          placeholder="Search prisoner name, ID, case # or cell..."
          aria-label="Global search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />

        {open && q && (
          <div className="e-combo-menu">
            {!hasHits && <div className="e-combo-empty">No matches found.</div>}

            {prisonerHits.length > 0 && (
              <>
                <div className="e-combo-label">Prisoners</div>
                {prisonerHits.map((p) => (
                  <button
                    type="button"
                    className="e-combo-item"
                    key={p.id}
                    onClick={() => openPrisonerPopup(p.id)}
                  >
                    <span>
                      <strong>
                        {p.firstName} {p.lastName}
                      </strong>
                    </span>
                    <span className="e-soft">
                      {p.id} • {p.caseNumber}
                    </span>
                  </button>
                ))}
              </>
            )}

            {cellHits.length > 0 && (
              <>
                <div className="e-combo-label">Cells</div>
                {cellHits.map((c) => (
                  <button
                    type="button"
                    className="e-combo-item"
                    key={c.id}
                    onClick={() => openCellPopup(c.id)}
                  >
                    <span>
                      <strong>{c.id}</strong> — {c.name}
                    </span>
                    <span className="e-soft">{c.classification}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Global Search Prisoner Popup */}
      {previewPrisoner && (
        <div
          className="e-modal-backdrop"
          onClick={() => setPreviewPrisonerId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Inmate Quick Profile"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2>
                  {previewPrisoner.firstName} {previewPrisoner.lastName}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Inmate Quick Profile • {previewPrisoner.id}
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setPreviewPrisonerId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                gap: "18px",
                alignItems: "center",
                padding: "16px",
                borderRadius: "12px",
                background: "var(--e-surface)",
                marginBottom: "18px",
              }}
            >
              <div className="e-photo-box">
                <Camera size={24} />
                <span>Inmate Photo</span>
                <span>{previewPrisoner.id}</span>
              </div>

              <dl className="e-dl" style={{ flex: 1 }}>
                <div className="e-dl-row">
                  <dt>Case Number</dt>
                  <dd>{previewPrisoner.caseNumber}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Current Cell</dt>
                  <dd>{previewPrisoner.currentCell || "Unassigned"}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Primary Offense</dt>
                  <dd>{previewPrisoner.offense}</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Classification</dt>
                  <dd>{previewPrisoner.classification} Security</dd>
                </div>
                <div className="e-dl-row">
                  <dt>Custody Status</dt>
                  <dd>{previewPrisoner.status}</dd>
                </div>
              </dl>
            </div>

            <div className="e-head-actions">
              <Link
                to={`/employee/prisoners/${previewPrisoner.id}`}
                className="e-btn e-btn-outline"
                onClick={() => setPreviewPrisonerId(null)}
              >
                Open Full Prisoner Record <ArrowUpRight size={15} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setPreviewPrisonerId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Search Cell Popup */}
      {previewCell && (
        <div
          className="e-modal-backdrop"
          onClick={() => setPreviewCellId(null)}
        >
          <div
            className="e-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cell Quick Overview"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="e-modal-head">
              <div>
                <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Building2 size={19} />
                  {previewCell.id} — {previewCell.name}
                </h2>
                <p className="e-soft" style={{ margin: "2px 0 0" }}>
                  Cell Location & Capacity Overview
                </p>
              </div>
              <button
                type="button"
                className="e-icon-btn"
                aria-label="Close popup"
                onClick={() => setPreviewCellId(null)}
              >
                <X size={18} />
              </button>
            </div>

            <dl className="e-dl" style={{ marginBottom: "18px" }}>
              <div className="e-dl-row">
                <dt>Building</dt>
                <dd>{previewCell.building || "Unassigned Building"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Block</dt>
                <dd>{previewCell.block || "Unassigned Block"}</dd>
              </div>
              <div className="e-dl-row">
                <dt>Cell</dt>
                <dd>
                  {previewCell.id} ({previewCell.name})
                </dd>
              </div>
              <div className="e-dl-row">
                <dt>Current Capacity</dt>
                <dd>
                  <strong>
                    {previewCell.occupants.length} / {previewCell.capacity}
                  </strong>{" "}
                  beds occupied ({previewCell.classification} Security •{" "}
                  {previewCell.status})
                </dd>
              </div>
            </dl>

            <div className="e-head-actions">
              <Link
                to={`/employee/cells/${previewCell.id}`}
                className="e-btn e-btn-outline"
                onClick={() => setPreviewCellId(null)}
              >
                Open Full Cell Details <ArrowUpRight size={15} />
              </Link>
              <button
                type="button"
                className="e-btn e-btn-primary"
                onClick={() => setPreviewCellId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- Profile dropdown ---------- */
function ProfileMenu({ officer, initials }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="e-profile-menu" ref={ref}>
      <button
        type="button"
        className="e-profile e-profile-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="e-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="e-profile-name">{officer}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>

      {open && (
        <div className="e-menu" role="menu">
          <Link
            role="menuitem"
            className="e-menu-item"
            to="/employee/profile"
            onClick={() => setOpen(false)}
          >
            <UserCircle size={16} aria-hidden="true" />
            My Profile
          </Link>
          <button
            type="button"
            role="menuitem"
            className="e-menu-item is-danger"
            onClick={() => {
              setOpen(false);
              clearStoredSession();
              window.location.replace("/");
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Notification bell ---------- */
function EmployeeNotifications({ pendingProfileUpdates = [] }) {
  const navigate = useNavigate();
  const session = getAuthSession();
  const storageKey = `wbc_emp_read_notifs_${session?.userID ?? session?.email ?? "staff"}`;

  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const readSet = new Set(readIds);
  const items = pendingProfileUpdates.map((r) => ({
    id: `profile-req-${r.requestId}`,
    title: `${r.visitorName} (Visitor #${r.visitorID})`,
    description: `Profile update pending: ${(r.changedFields || []).map((f) => f.label).join(", ") || "Details changed"}`,
    submittedAt: r.submittedAt,
  }));
  const unreadCount = items.filter((n) => !readSet.has(n.id)).length;

  const markRead = (id) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev.slice(-80), id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <div className="e-profile-menu" ref={ref}>
      <button
        type="button"
        className="e-icon-btn"
        aria-label="Notifications"
        title="Pending approval notifications"
        onClick={() => setOpen((o) => !o)}
        style={{ position: "relative" }}
      >
        <Bell size={19} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            style={{
              position: "absolute",
              top: "2px",
              right: "2px",
              minWidth: "16px",
              height: "16px",
              padding: "0 4px",
              borderRadius: "999px",
              background: "#c62828",
              color: "#fff",
              fontSize: "10px",
              fontWeight: 700,
              display: "grid",
              placeItems: "center",
            }}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="e-menu"
          role="menu"
          style={{ width: "310px", maxHeight: "360px", overflowY: "auto", padding: "8px" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "6px 8px 8px",
              borderBottom: "1px solid var(--e-border)",
              marginBottom: "6px",
              fontSize: "12px",
            }}
          >
            <strong>Notifications</strong>
            <span className="e-soft">{items.length} pending</span>
          </div>

          {items.length === 0 ? (
            <div className="e-soft" style={{ padding: "12px 8px", fontSize: "12px" }}>
              No pending visitor profile updates.
            </div>
          ) : (
            items.map((item) => {
              const isUnread = !readSet.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="e-menu-item"
                  style={{
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: "2px",
                    opacity: isUnread ? 1 : 0.72,
                    borderLeft: isUnread ? "3px solid var(--e-indigo)" : "3px solid transparent",
                  }}
                  onClick={() => {
                    markRead(item.id);
                    setOpen(false);
                    navigate("/employee/visitors?tab=approvals");
                  }}
                >
                  <strong style={{ fontSize: "12px" }}>
                    {isUnread ? "• " : ""}
                    {item.title}
                  </strong>
                  <span className="e-soft" style={{ fontSize: "11px", textAlign: "left" }}>
                    {item.description}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- Layout ---------- */
export default function EmployeeLayout({ theme: externalTheme, onToggleTheme }) {
  const { currentOfficer } = usePrisoners();
  const { pendingProfileUpdates = [] } = useVisitors();
  // Cell assignments take effect immediately (there is no approval step in the API),
  // so the only sidebar badge is pending visitor profile updates.
  const badgeCounts = {
    pendingProfileUpdates: pendingProfileUpdates.length,
  };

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

  let lastGroup;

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
            const count = item.badgeKey ? badgeCounts[item.badgeKey] || 0 : 0;
            const showHeading = item.group && item.group !== lastGroup;
            lastGroup = item.group;

            return (
              <li key={item.id} className="e-nav-entry">
                {showHeading && (
                  <div className="e-nav-group-title">{item.group}</div>
                )}
                <NavLink
                  to={item.to}
                  title={item.label}
                  className={({ isActive }) =>
                    `e-nav-link ${isActive ? "is-active" : ""}`
                  }
                >
                  <Icon size={20} aria-hidden="true" />
                  <span className="e-label">{item.label}</span>
                  {count > 0 && (
                    <span
                      className="e-nav-badge"
                      aria-label={`${count} pending`}
                    >
                      {count}
                    </span>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="e-shell">
        <header className="e-topbar">
          <div className="e-topbar-left">
            <button
              type="button"
              className="e-icon-btn"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((c) => !c)}
            >
              <PanelLeft size={20} />
            </button>
            <GlobalSearch />
          </div>

          <div className="e-topbar-right">
            <button
              type="button"
              className="e-icon-btn"
              aria-label={`Switch to ${
                activeTheme === "dark" ? "light" : "dark"
              } mode`}
              title={`Switch to ${
                activeTheme === "dark" ? "light" : "dark"
              } mode`}
              onClick={handleThemeToggle}
            >
              {activeTheme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            </button>

            <EmployeeNotifications pendingProfileUpdates={pendingProfileUpdates} />

            <ProfileMenu officer={currentOfficer} initials={initials} />
          </div>
        </header>

        <main>
          <Outlet />
        </main>
      </div>
    </div>
  );
}